"""How a gRPC service describes itself: its address, its sign-in and its compiled .proto files."""

import hashlib
from urllib.parse import urlsplit

from pydantic import Base64Bytes, BaseModel, HttpUrl, ValidationError, model_validator

from vasishta.world.core.described import Described
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.grpc.config import GrpcConfig
from vasishta.world.protocols.grpc.descriptors import cut, parse
from vasishta.world.security.api.calling import Calling
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.api.key import Key
from vasishta.world.security.api.signed import Signed
from vasishta.world.security.registry import AuthConfig

TAKES = (
    "a JSON object of url, version, auth and descriptors: url the real origin, as "
    "'https://api.example.com:443'; version a string; auth one of {'type': 'public'}, "
    "{'type': 'key', 'place': 'header', 'name': 'authorization', 'prefix': 'Bearer'}, "
    "{'type': 'basic'}, or {'type': 'oauth', 'grant': 'authorization_code', 'token_url': ..., "
    "'authorize_url': ..., 'scopes': [...]}; descriptors the vendor's .proto files compiled in "
    "python with grpc_tools.protoc.main(['protoc', '-I<folder>', "
    "'-I' + grpc_tools.__path__[0] + '/_proto', '--include_imports', "
    "'--include_source_info', '--descriptor_set_out=<out>', '<file>.proto']), the file it "
    "writes as base64; each method's comment is what search finds"
)


class GrpcSpec(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    url: HttpUrl
    version: str
    auth: AuthConfig
    descriptors: Base64Bytes

    @model_validator(mode="before")
    @classmethod
    def bound(cls, data: object) -> object:
        """Calls go to the url's host and no other, whatever the file says."""
        if isinstance(data, dict) and isinstance(data.get("auth"), dict):
            host = urlsplit(str(data.get("url"))).hostname or ""
            return {**data, "auth": {**data["auth"], "allowed_hosts": [host]}}
        return data


def read(text: str) -> GrpcSpec:
    try:
        return GrpcSpec.model_validate_json(text)
    except ValidationError as error:
        faults = "; ".join(
            f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
            for one in error.errors()
        )
        raise Refused(Refusal.PAYLOAD_INVALID, f"the gRPC spec: {faults}") from error


def carried[Scheme: BaseModel](scheme: Scheme) -> Scheme:
    """The scheme, once it is one that metadata can carry."""
    if not isinstance(scheme, Calling) or isinstance(scheme, Connection):
        raise Refused(Refusal.PAYLOAD_INVALID, "this sign-in does not call an API")
    if isinstance(scheme, Key) and scheme.place == "query":
        raise Refused(Refusal.PAYLOAD_INVALID, "gRPC has no query; the key goes in a header")
    if isinstance(scheme, Signed):
        raise Refused(Refusal.PAYLOAD_INVALID, "a signed request cannot go over gRPC")
    return scheme


def describe(text: str) -> Described:
    """The plug services take: the config, the api auth, one document per method."""
    spec = read(text)
    digest = hashlib.sha256(text.encode()).hexdigest()
    return Described(
        config=GrpcConfig(url=spec.url, version=spec.version, hash=digest),
        auth=carried(spec.auth),
        documents=cut(parse(spec.descriptors)),
    )
