"""How a GraphQL service describes itself: its address, its sign-in and its schema."""

import hashlib
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, HttpUrl, JsonValue, ValidationError, model_validator

from vasishta.world.core.described import Described
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.graphql.config import GraphqlConfig
from vasishta.world.protocols.graphql.schema import cut, load
from vasishta.world.security.api.calling import Calling
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.registry import AuthConfig

TAKES = (
    "a JSON object of url, version, auth and schema: url the one address calls are posted to, "
    "as 'https://api.example.com/graphql'; version a string; auth one of {'type': 'public'}, "
    "{'type': 'key', 'place': 'header', 'name': 'authorization', 'prefix': 'Bearer'}, "
    "{'type': 'basic'}, or {'type': 'oauth', 'grant': 'authorization_code', 'token_url': ..., "
    "'authorize_url': ..., 'scopes': [...]}; schema the vendor's .graphql file as text, or the "
    "object with __schema that its API answers to the full introspection query, descriptions "
    "included; each operation's description is what search finds"
)


class GraphqlSpec(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    url: HttpUrl
    version: str
    auth: AuthConfig
    given: str | dict[str, JsonValue] = Field(alias="schema")

    @model_validator(mode="before")
    @classmethod
    def bound(cls, data: object) -> object:
        """Calls go to the url's host and no other, whatever the file says."""
        if isinstance(data, dict) and isinstance(data.get("auth"), dict):
            host = urlsplit(str(data.get("url"))).hostname or ""
            return {**data, "auth": {**data["auth"], "allowed_hosts": [host]}}
        return data


def read(text: str) -> GraphqlSpec:
    try:
        return GraphqlSpec.model_validate_json(text)
    except ValidationError as error:
        faults = "; ".join(
            f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
            for one in error.errors()
        )
        raise Refused(Refusal.PAYLOAD_INVALID, f"the GraphQL spec: {faults}") from error


def describe(text: str) -> Described:
    """The plug services take: the config, the api auth, the documents of the schema."""
    spec = read(text)
    if not isinstance(spec.auth, Calling) or isinstance(spec.auth, Connection):
        raise Refused(Refusal.PAYLOAD_INVALID, "this sign-in does not call an API")
    digest = hashlib.sha256(text.encode()).hexdigest()
    return Described(
        config=GraphqlConfig(url=spec.url, version=spec.version, hash=digest),
        auth=spec.auth,
        documents=cut(load(spec.given)),
    )
