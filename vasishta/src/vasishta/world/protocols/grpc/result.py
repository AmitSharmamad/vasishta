"""What came back, one shape for every status; bytes and a reply too big become files."""

import base64
import json

from google.protobuf.descriptor import Descriptor, FieldDescriptor
from google.protobuf.json_format import MessageToDict, SerializeToJsonError
from google.protobuf.message import DecodeError
from google.protobuf.message_factory import GetMessageClass
from pydantic import BaseModel, Field, JsonValue

from vasishta.config import Config
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.grpc.checks import Prepared
from vasishta.world.protocols.grpc.descriptors import KNOWN, kind, mapped
from vasishta.world.protocols.grpc.send import Ended, Sent
from vasishta.world.protocols.rest.result import redact
from vasishta.world.sandbox.files import UNKNOWN, File, stage

#: The most bytes a field shows as base64: an id, a hash or a key fits, a file does not.
INLINE_BYTES = 64


class GrpcResponse(BaseModel):
    model_config = {"frozen": True}

    #: The status by its gRPC name; none when the call was cut before the service gave one.
    status: str | None
    reason: str
    elapsed_ms: int
    headers: dict[str, str] = Field(default_factory=dict)
    body: JsonValue = None
    file: File | None = None
    ended: Ended = "closed"


def kept(headers: list[tuple[str, str | bytes]], secrets: list[str]) -> dict[str, str]:
    """Every piece of metadata that is text, repeats joined, minus echoes of a secret."""
    out: dict[str, str] = {}
    for name, value in headers:
        if isinstance(value, bytes) or any(secret and secret in value for secret in secrets):
            continue
        out[name] = f"{out[name]}, {value}" if name in out else value
    return out


def one(config: Config, field: FieldDescriptor, value: JsonValue) -> JsonValue:
    """One value of a field: long bytes as the file they were kept in, a message walked into."""
    if isinstance(value, str) and kind(field) == "base64":
        raw = base64.b64decode(value)
        if len(raw) > INLINE_BYTES:
            return stage(config, raw, UNKNOWN, None).model_dump(mode="json")
    inner = field.message_type
    if isinstance(value, dict) and inner is not None and inner.full_name not in KNOWN:
        return filed(config, inner, value)
    return value


def filed(config: Config, message: Descriptor, body: dict[str, JsonValue]) -> dict[str, JsonValue]:
    """The message's JSON with every long run of bytes in it a file."""
    out: dict[str, JsonValue] = {}
    for name, value in body.items():
        field = message.fields_by_name[name]
        held = mapped(field)
        if held is not None and isinstance(value, dict):
            out[name] = {key: one(config, held, item) for key, item in value.items()}
        elif field.is_repeated and isinstance(value, list):
            out[name] = [one(config, field, item) for item in value]
        else:
            out[name] = one(config, field, value)
    return out


def decoded(config: Config, prepared: Prepared, raw: bytes) -> JsonValue:
    """A reply as the method's own type, then as JSON under the names the .proto gives."""
    replied = prepared.method.output_type
    try:
        shown = MessageToDict(
            GetMessageClass(replied).FromString(raw),
            preserving_proto_field_name=True,
            descriptor_pool=prepared.pool,
        )
    except (DecodeError, SerializeToJsonError, TypeError) as error:
        message = f"the service answered, but not with a {replied.full_name} we can read: {error}"
        raise Refused(Refusal.PAYLOAD_INVALID, message) from error
    return shown if replied.full_name in KNOWN else filed(config, replied, shown)


def read(
    sent: Sent, prepared: Prepared, secrets: list[str], config: Config, limit: int
) -> GrpcResponse:
    """The response; `limit` is the most characters it may take before the body is a file."""
    out = GrpcResponse(
        status=None if sent.status is None else sent.status.name,
        reason=redact(sent.reason, secrets),
        elapsed_ms=sent.elapsed_ms,
        headers=kept(sent.headers, secrets),
        ended=sent.ended,
    )
    if not sent.replies:
        return out
    replies = [decoded(config, prepared, raw) for raw in sent.replies]
    whole: JsonValue = replies if prepared.method.server_streaming else replies[0]
    text = redact(json.dumps(whole, ensure_ascii=False), secrets)
    try:
        body: JsonValue = json.loads(text)
    except ValueError:
        body = text
    inline = out.model_copy(update={"body": body})
    if len(inline.model_dump_json()) > limit:
        name = f"{prepared.method.name}.json"
        inline = out.model_copy(
            update={"file": stage(config, text.encode(), "application/json", name)}
        )
    return inline
