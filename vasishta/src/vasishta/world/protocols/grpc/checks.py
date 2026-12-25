"""Before anything is sent: the host is the service's, the method known, the message its type."""

import base64
import json
from dataclasses import dataclass

from google.protobuf.descriptor import MethodDescriptor
from google.protobuf.descriptor_pool import DescriptorPool
from google.protobuf.json_format import Parse, ParseError
from google.protobuf.message import EncodeError
from google.protobuf.message_factory import GetMessageClass
from pydantic import BaseModel, JsonValue

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.protocols.grpc.call import GrpcCall
from vasishta.world.protocols.grpc.config import GrpcConfig
from vasishta.world.protocols.grpc.descriptors import KNOWN, Proto, compiled, pooled
from vasishta.world.protocols.grpc.spec import carried
from vasishta.world.security.api.calling import Calling, check_url
from vasishta.world.security.auth import Auth

#: How gRPC marks metadata whose value is bytes, which the call writes as base64.
BINARY = "-bin"
#: What goes beside the messages, either way, in order; a name may stand more than once.
Metadata = list[tuple[str, str | bytes]]
#: What protobuf's library throws at JSON that does not fit: two errors of its own, and those that
#: its reading of a single value lets through.
UNFIT = (
    ParseError,
    EncodeError,
    ArithmeticError,
    AttributeError,
    LookupError,
    SystemError,
    TypeError,
    ValueError,
)


@dataclass(frozen=True)
class Prepared:
    """The call with every check behind it: the address, the method, the metadata, the messages."""

    url: str
    method: MethodDescriptor
    pool: DescriptorPool
    headers: Metadata
    messages: list[bytes]
    timeouts: Timeouts

    @property
    def path(self) -> str:
        return f"/{self.method.containing_service.full_name}/{self.method.name}"


def found(pool: DescriptorPool, name: str) -> MethodDescriptor:
    service, _, method = name.partition("/")
    try:
        return pool.FindServiceByName(service).methods_by_name[method]
    except KeyError as error:
        message = f"no method {name}; give it as its document does, 'package.Service/Method'"
        raise Refused(Refusal.MALFORMED_CALL, message) from error


def messages(call: GrpcCall, method: MethodDescriptor) -> list[JsonValue]:
    """What goes out, in order: each of a list where the method takes many, else the one message."""
    if method.client_streaming and isinstance(call.message, list):
        return call.message
    return [call.message]


def encoded(pool: DescriptorPool, method: MethodDescriptor, message: JsonValue) -> bytes:
    """The message as the method's own type; one that does not fit is refused, and why is said."""
    asked = method.input_type
    if not isinstance(message, dict) and asked.full_name not in KNOWN:
        said = f"each message is an object of {asked.full_name}'s fields"
        raise Refused(Refusal.MALFORMED_CALL, said)
    try:
        made = Parse(json.dumps(message), GetMessageClass(asked)(), descriptor_pool=pool)
        return made.SerializeToString()
    except UNFIT as error:
        said = f"the message is not a {asked.full_name}: {error}"
        raise Refused(Refusal.MALFORMED_CALL, said) from error


def metadata(headers: dict[str, str]) -> Metadata:
    """The headers as gRPC's client takes them, which alone says what a name and a value may be."""
    given: Metadata = []
    for name, value in headers.items():
        key = name.lower()
        if key.endswith(BINARY):
            given += [(key, binary(key, one.strip())) for one in value.split(",")]
        else:
            given.append((key, value))
    return given


def binary(name: str, value: str) -> bytes:
    """One value's bytes from its base64, padded or not."""
    try:
        return base64.b64decode(value + "=" * (-len(value) % 4), validate=True)
    except ValueError as error:
        raise Refused(Refusal.MALFORMED_CALL, f"{name} holds bytes; give base64") from error


def configured(call: GrpcCall, config: BaseModel) -> GrpcConfig:
    """The service's config, once it is a gRPC service's; checked before its documents are read."""
    if not isinstance(config, GrpcConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not called over gRPC")
    return config


def check(call: GrpcCall, config: GrpcConfig, auth: Auth, proto: Proto) -> Prepared:
    """The config, auth and the method's .proto are handed in; the rows are the tool's."""
    if not isinstance(auth.config, Calling):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no way to be called")
    scheme = carried(auth.config)
    check_url(str(config.url), scheme.allowed_hosts)
    pool = pooled(compiled(proto))
    method = found(pool, call.method)
    limits = config.timeouts
    if call.timeout is not None:
        limits = limits.model_copy(update={"total_s": call.timeout})
    return Prepared(
        url=str(config.url),
        method=method,
        pool=pool,
        headers=metadata(call.headers),
        messages=[encoded(pool, method, one) for one in messages(call, method)],
        timeouts=limits,
    )
