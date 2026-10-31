"""How a REST service describes itself: its OpenAPI 3.1 document, read into what services keep."""

import hashlib
from collections.abc import Callable
from urllib.parse import urlsplit

from pydantic import HttpUrl, TypeAdapter

from vasishta.world.core.described import Described
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.protocols.rest.openapi import admit, cut
from vasishta.world.protocols.rest.references import inline
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.key import Key
from vasishta.world.security.api.oauth import OAuth
from vasishta.world.security.api.public import Public
from vasishta.world.security.registry import AuthConfig

Scheme = dict[str, object]
TAKES = (
    "an OpenAPI 3.1 document you author from whatever the vendor publishes (an OpenAPI or "
    "Swagger file of any version, a discovery document, the API reference pages), with the "
    "real API origin in `servers` and the vendor's auth in `components.securitySchemes`; the "
    "spec is indexed as written, so each operation's summary, description, parameters and "
    "request body are what search finds"
)


def address(document: dict[str, object]) -> HttpUrl:
    """The first server, which must be a real origin; a template or none refuses."""
    servers = document.get("servers")
    first = servers[0] if isinstance(servers, list) and servers else None
    url = first.get("url") if isinstance(first, dict) else None
    if not isinstance(url, str) or "{" in url or not url.startswith("http"):
        raise Refused(Refusal.PAYLOAD_INVALID, "the spec names no real server URL in servers")
    return TypeAdapter(HttpUrl).validate_python(url)


def scheme_of(document: dict[str, object]) -> Scheme:
    """The security scheme to start with: the first requirement's, else the first declared."""
    components = document.get("components")
    declared = components.get("securitySchemes") if isinstance(components, dict) else None
    if not isinstance(declared, dict) or not declared:
        return {}
    requirements = document.get("security")
    first = requirements[0] if isinstance(requirements, list) and requirements else None
    name = next(iter(first)) if isinstance(first, dict) and first else next(iter(declared))
    scheme = inline(document, declared.get(name))
    if not isinstance(scheme, dict):
        raise Refused(Refusal.PAYLOAD_INVALID, f"security scheme {name} is not declared")
    return scheme


def oauth(scheme: Scheme, hosts: list[str]) -> AuthConfig:
    """The grant from the flows the spec declares: authorization code, else client credentials."""
    flows = scheme.get("flows")
    flows = flows if isinstance(flows, dict) else {}
    code = flows.get("authorizationCode")
    if isinstance(code, dict) and "tokenUrl" in code:
        return OAuth(
            allowed_hosts=hosts,
            grant="authorization_code",
            token_url=code["tokenUrl"],
            authorize_url=code.get("authorizationUrl"),
            scopes=sorted(code.get("scopes", {}) or {}),
        )
    machine = flows.get("clientCredentials")
    if isinstance(machine, dict) and "tokenUrl" in machine:
        return OAuth(allowed_hosts=hosts, grant="client_credentials", token_url=machine["tokenUrl"])
    raise Refused(Refusal.PAYLOAD_INVALID, "the oauth2 scheme declares no usable flow")


def http(scheme: Scheme, hosts: list[str]) -> AuthConfig:
    variant = scheme.get("scheme")
    if variant == "bearer":
        return Key(allowed_hosts=hosts, place="header", name="Authorization", prefix="Bearer")
    if variant == "basic":
        return Basic(allowed_hosts=hosts)
    raise Refused(Refusal.PAYLOAD_INVALID, f"unsupported http scheme {variant}")


def key(scheme: Scheme, hosts: list[str]) -> AuthConfig:
    place, name = scheme.get("in"), scheme.get("name")
    if place not in ("header", "query") or not isinstance(name, str):
        raise Refused(Refusal.PAYLOAD_INVALID, "an apiKey scheme names a header or query parameter")
    return Key(allowed_hosts=hosts, place=place, name=name)


MAKERS: dict[str, Callable[[Scheme, list[str]], AuthConfig]] = {
    "http": http,
    "apiKey": key,
    "oauth2": oauth,
}


def auth(document: dict[str, object], hosts: list[str]) -> AuthConfig:
    """How the API is called, from its security scheme; no scheme means a public API."""
    scheme = scheme_of(document)
    if not scheme:
        return Public(allowed_hosts=hosts)
    maker = MAKERS.get(str(scheme.get("type")))
    if maker is None:
        message = f"unsupported security scheme type {scheme.get('type')}"
        raise Refused(Refusal.PAYLOAD_INVALID, message)
    return maker(scheme, hosts)


def describe(text: str) -> Described:
    """The plug services take: the config, the api auth, one piece per operation."""
    document = admit(text)
    url = address(document)
    hosts = [urlsplit(str(url)).hostname or ""]
    pieces = cut(document)
    info = document.get("info")
    version = str(info.get("version", "0")) if isinstance(info, dict) else "0"
    config = RestConfig(url=url, version=version, hash=hashlib.sha256(text.encode()).hexdigest())
    return Described(config=config, auth=auth(document, hosts), pieces=pieces)
