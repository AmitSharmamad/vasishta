"""Before anything is sent: the host is the service's, the method known, the message its type."""

from dataclasses import dataclass

from google.protobuf.descriptor import MethodDescriptor
from google.protobuf.descriptor_pool import DescriptorPool
from google.protobuf.json_format import ParseDict, ParseError
from google.protobuf.message_factory import GetMessageClass
from pydantic import BaseModel

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.protocols.grpc.call import GrpcCall, Message
from vasishta.world.protocols.grpc.config import GrpcConfig
from vasishta.world.protocols.grpc.descriptors import compiled, pooled
from vasishta.world.protocols.grpc.spec import carried
from vasishta.world.security.api.calling import Calling, check_url
from vasishta.world.security.auth import Auth

#: How gRPC marks metadata whose value is bytes, which a call written as text cannot give.
BINARY = "-bin"


@dataclass(frozen=True)
class Prepared:
    """The call with every check behind it: the address, the method, the metadata, the messages."""

    url: str
    method: MethodDescriptor
    pool: DescriptorPool
    headers: dict[str, str]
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


def encoded(pool: DescriptorPool, method: MethodDescriptor, message: Message) -> bytes:
    """The message as the method's own type; a field that does not fit is named."""
    try:
        made = ParseDict(message, GetMessageClass(method.input_type)(), descriptor_pool=pool)
    except ParseError as error:
        raise Refused(Refusal.MALFORMED_CALL, str(error)) from error
    return made.SerializeToString()


def configured(call: GrpcCall, config: BaseModel) -> GrpcConfig:
    """The service's config, once it is a gRPC service's; checked before its documents are read."""
    if not isinstance(config, GrpcConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not called over gRPC")
    return config


def check(call: GrpcCall, config: GrpcConfig, auth: Auth, proto: str) -> Prepared:
    """The config, auth and the method's .proto text are handed in; the rows are the tool's."""
    if not isinstance(auth.config, Calling):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no way to be called")
    scheme = carried(auth.config)
    check_url(str(config.url), scheme.allowed_hosts)
    pool = pooled(compiled(proto))
    method = found(pool, call.method)
    if isinstance(call.message, list) and not method.client_streaming:
        raise Refused(Refusal.MALFORMED_CALL, f"{call.method} takes one message, not a list")
    messages = call.message if isinstance(call.message, list) else [call.message]
    names = {name.lower() for name in scheme.allowed_headers}
    allowed = {name for name in names if not name.endswith(BINARY)}
    return Prepared(
        url=str(config.url),
        method=method,
        pool=pool,
        headers={k.lower(): v for k, v in call.headers.items() if k.lower() in allowed},
        messages=[encoded(pool, method, message) for message in messages],
        timeouts=config.timeouts,
    )
