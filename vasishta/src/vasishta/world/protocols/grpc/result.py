"""What came back, one shape for every status; bytes and a reply too big become files."""

import base64
import json
from dataclasses import replace

import grpc
from google.protobuf.descriptor import Descriptor, FieldDescriptor, MethodDescriptor
from google.protobuf.json_format import MessageToDict, SerializeToJsonError
from google.protobuf.message import DecodeError
from google.protobuf.message_factory import GetMessageClass
from pydantic import BaseModel, Field, JsonValue

from vasishta.config import Config
from vasishta.world.protocols.grpc.checks import Metadata, Prepared
from vasishta.world.protocols.grpc.descriptors import KNOWN, kind, mapped
from vasishta.world.protocols.grpc.send import Sent
from vasishta.world.protocols.rest.result import redact
from vasishta.world.sandbox.files import UNKNOWN, File, stage

#: The most bytes a field shows as base64: an id, a hash or a key fits, a file does not.
INLINE_BYTES = 64


class GrpcResponse(BaseModel):
    model_config = {"frozen": True}

    #: The status by its gRPC name, the service's or, for a call that broke, the client's.
    status: str
    reason: str
    elapsed_ms: int
    headers: dict[str, str] = Field(default_factory=dict)
    body: JsonValue = None
    trailers: dict[str, str] = Field(default_factory=dict)
    file: File | None = None


def kept(headers: Metadata, secrets: list[str]) -> dict[str, str]:
    """Every piece of metadata, bytes as base64 and repeats joined, minus echoes of a secret."""
    out: dict[str, str] = {}
    for name, value in headers:
        held = value if isinstance(value, bytes) else value.encode()
        if any(secret and secret.encode() in held for secret in secrets):
            continue
        text = base64.b64encode(value).decode() if isinstance(value, bytes) else value
        out[name] = f"{out[name]}, {text}" if name in out else text
    return out


def hidden(raw: bytes, secrets: list[str]) -> bytes:
    """The bytes with each secret in them starred out, as long as before, so they still read."""
    for secret in [one.encode() for one in secrets if one]:
        raw = raw.replace(secret, b"*" * len(secret))
    return raw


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
    """The message's JSON with every long run of bytes in its fields a file."""
    out = dict(body)
    for field in message.fields:
        value = body.get(field.name)
        held = mapped(field)
        if held is not None and isinstance(value, dict):
            out[field.name] = {key: one(config, held, item) for key, item in value.items()}
        elif field.is_repeated and isinstance(value, list):
            out[field.name] = [one(config, field, item) for item in value]
        elif value is not None:
            out[field.name] = one(config, field, value)
    return out


def readable(sent: Sent, method: MethodDescriptor) -> Sent:
    """The status table's row for a reply that cannot be read: the call ends there, INTERNAL."""
    for place, reply in enumerate(sent.replies):
        try:
            GetMessageClass(method.output_type).FromString(reply)
        except DecodeError as error:
            before = sent.replies[:place]
            return replace(sent, replies=before, status=grpc.StatusCode.INTERNAL, reason=str(error))
    return sent


def counted(sent: Sent, method: MethodDescriptor) -> Sent:
    """The table's row for a method of one reply: that reply with OK, or an error and none."""
    well = sent.status is grpc.StatusCode.OK
    if method.server_streaming or (well and len(sent.replies) == 1):
        return sent
    if not well:
        return replace(sent, replies=[])
    reason = f"{len(sent.replies)} replies from a method that gives one"
    return replace(sent, replies=[], status=grpc.StatusCode.UNIMPLEMENTED, reason=reason)


def decoded(config: Config, prepared: Prepared, raw: bytes, secrets: list[str]) -> JsonValue:
    """A reply as JSON under the names the .proto gives; what JSON cannot show is kept as a file."""
    replied = prepared.method.output_type
    try:
        shown = MessageToDict(
            GetMessageClass(replied).FromString(raw),
            preserving_proto_field_name=True,
            descriptor_pool=prepared.pool,
        )
    except (DecodeError, SerializeToJsonError, TypeError, ValueError):
        kept_as = f"{replied.full_name}.binpb"
        return stage(config, hidden(raw, secrets), UNKNOWN, kept_as).model_dump(mode="json")
    return shown if replied.full_name in KNOWN else filed(config, replied, shown)


def read(
    sent: Sent, prepared: Prepared, secrets: list[str], config: Config, limit: int
) -> GrpcResponse:
    """The response; `limit` is the most characters it may take before the body is a file."""
    came = counted(readable(sent, prepared.method), prepared.method)
    out = GrpcResponse(
        status=came.status.name,
        reason=redact(came.reason, secrets),
        elapsed_ms=came.elapsed_ms,
        headers=kept(came.headers, secrets),
        trailers=kept(came.trailers, secrets),
    )
    if not came.replies:
        return out
    replies = [decoded(config, prepared, raw, secrets) for raw in came.replies]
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
