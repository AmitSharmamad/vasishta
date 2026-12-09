"""A small gRPC vendor on a real socket: its .proto as protoc compiles it, its spec, its server."""

import asyncio
import base64
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field

import grpc
from google.protobuf.descriptor_pb2 import FileDescriptorProto, FileDescriptorSet
from google.protobuf.json_format import MessageToDict, ParseDict
from google.protobuf.message_factory import GetMessageClass
from google.protobuf.struct_pb2 import DESCRIPTOR as STRUCT
from google.protobuf.timestamp_pb2 import DESCRIPTOR as TIMESTAMP
from grpc import aio
from pydantic import JsonValue

from vasishta.world.protocols.grpc.descriptors import pooled

Context = aio.ServicerContext[bytes, bytes]
Told = dict[str, JsonValue]
KEY = {"type": "key", "place": "header", "name": "Authorization", "prefix": "token"}
PUBLIC = {"type": "public"}
NOTE = ".notes.Note"
ENTRY = {"options": {"mapEntry": True}}
#: name, number, type, and what else protoc writes of the field.
FIELDS: list[dict[str, object]] = [
    {"name": "name", "number": 1, "type": "TYPE_STRING"},
    {"name": "size", "number": 2, "type": "TYPE_INT64"},
    {"name": "color", "number": 3, "type": "TYPE_ENUM", "typeName": ".notes.Color"},
    {"name": "raw_data", "number": 4, "type": "TYPE_BYTES"},
    {"name": "at", "number": 5, "type": "TYPE_MESSAGE", "typeName": ".google.protobuf.Timestamp"},
    {"name": "free", "number": 6, "type": "TYPE_MESSAGE", "typeName": ".google.protobuf.Struct"},
    {"name": "kids", "number": 7, "type": "TYPE_MESSAGE", "typeName": NOTE},
    {"name": "parts", "number": 8, "type": "TYPE_BYTES"},
    {"name": "named", "number": 9, "type": "TYPE_MESSAGE", "typeName": f"{NOTE}.NamedEntry"},
]
MANY = {"kids", "parts", "named"}


def method(name: str, *, takes_many: bool = False, gives_many: bool = False) -> dict[str, object]:
    both = {"inputType": NOTE, "outputType": NOTE}
    return {"name": name, **both, "clientStreaming": takes_many, "serverStreaming": gives_many}


METHODS = [
    method("Echo"),
    method("List", gives_many=True),
    method("Join", takes_many=True),
    method("Chat", takes_many=True, gives_many=True),
]


def compiled(*more: str) -> bytes:
    """The set protoc would write, imports first, with a comment on Echo; more methods by name."""
    optional = [
        {"label": "LABEL_REPEATED" if one["name"] in MANY else "LABEL_OPTIONAL", **one}
        for one in FIELDS
    ]
    entry = [
        {"name": "key", "number": 1, "type": "TYPE_STRING", "label": "LABEL_OPTIONAL"},
        {**FIELDS[6], "name": "value", "number": 2, "label": "LABEL_OPTIONAL"},
    ]
    notes = {
        "name": "notes.proto",
        "package": "notes",
        "syntax": "proto3",
        "dependency": [TIMESTAMP.name, STRUCT.name],
        "enumType": [
            {
                "name": "Color",
                "value": [{"name": "NONE", "number": 0}, {"name": "RED", "number": 1}],
            }
        ],
        "messageType": [
            {
                "name": "Note",
                "field": optional,
                "nestedType": [{"name": "NamedEntry", "field": entry, **ENTRY}],
            }
        ],
        "service": [{"name": "Notes", "method": [*METHODS, *(method(name) for name in more)]}],
        "sourceCodeInfo": {
            "location": [
                {"path": [6, 0, 2, 0], "leadingComments": " Say it back.\n Word for word.\n"}
            ]
        },
    }
    files = FileDescriptorSet()
    for known in (TIMESTAMP, STRUCT):
        known.CopyToProto(files.file.add())
    files.file.append(ParseDict(notes, FileDescriptorProto()))
    return files.SerializeToString()


def spec(url: str, auth: dict[str, str], *more: str) -> bytes:
    descriptors = base64.b64encode(compiled(*more)).decode()
    return json.dumps(
        {"url": url, "version": "1", "auth": auth, "descriptors": descriptors}
    ).encode()


Note = GetMessageClass(
    pooled(FileDescriptorSet.FromString(compiled())).FindMessageTypeByName("notes.Note")
)


def said(raw: bytes) -> Told:
    told: Told = MessageToDict(Note.FromString(raw), preserving_proto_field_name=True)
    return told


def note(**fields: object) -> bytes:
    return ParseDict(fields, Note()).SerializeToString()


@dataclass
class Vendor:
    """Remembers each call's metadata and messages, and answers by the first message's name."""

    seen: list[tuple[str, dict[str, str], list[Told]]] = field(default_factory=list)
    #: How long a slow answer takes, and the wait between the replies of a stream that drips.
    slow_s: float = 1.0

    async def met(self, asked: str, sent: dict[str, str], context: Context) -> None:
        """What a name stands for before any reply: a refusal, or a wait."""
        if asked == "private" and sent.get("authorization") != "token ghp_abc":
            await context.abort(grpc.StatusCode.UNAUTHENTICATED, "bad credentials")
        if asked == "fail":
            await context.abort(grpc.StatusCode.NOT_FOUND, f"no note for {sent['authorization']}")
        if asked == "nowhere":
            await context.abort(grpc.StatusCode.NOT_FOUND, "no such note")
        if asked == "slow":
            await asyncio.sleep(self.slow_s)

    async def answer(
        self, name: str, messages: list[bytes], context: Context
    ) -> AsyncIterator[bytes]:
        sent = {k: str(v) for k, v in context.invocation_metadata() or ()}
        told = [said(raw) for raw in messages]
        self.seen.append((name, sent, told))
        asked = str(told[0].get("name", "")) if told else ""
        await self.met(asked, sent, context)
        for raw in messages:
            yield note(name=f"you sent {sent['authorization']}") if asked == "secret" else raw
            if asked == "drip":
                await asyncio.sleep(self.slow_s)
                yield raw
            if asked == "break":
                await context.abort(grpc.StatusCode.UNAVAILABLE, "gone")

    async def every(self, stream: AsyncIterator[bytes], context: Context) -> AsyncIterator[bytes]:
        """Chat: every message back, once all are in."""
        messages = [raw async for raw in stream]
        async for reply in self.answer("Chat", messages, context):
            yield reply

    async def joined(self, stream: AsyncIterator[bytes], context: Context) -> bytes:
        """Join: the names of every message in one."""
        messages = [raw async for raw in stream]
        names = [str(said(raw)["name"]) async for raw in self.answer("Join", messages, context)]
        return note(name=" ".join(names))

    async def echo(self, raw: bytes, context: Context) -> bytes:
        async for reply in self.answer("Echo", [raw], context):
            return reply
        return b""

    async def listed(self, raw: bytes, context: Context) -> AsyncIterator[bytes]:
        async for reply in self.answer("List", [raw], context):
            yield reply

    def handlers(self) -> grpc.GenericRpcHandler:
        return grpc.method_handlers_generic_handler(
            "notes.Notes",
            {
                "Echo": grpc.unary_unary_rpc_method_handler(self.echo),
                "Later": grpc.unary_unary_rpc_method_handler(self.echo),
                "List": grpc.unary_stream_rpc_method_handler(self.listed),
                "Join": grpc.stream_unary_rpc_method_handler(self.joined),
                "Chat": grpc.stream_stream_rpc_method_handler(self.every),
            },
        )


@asynccontextmanager
async def serving(vendor: Vendor) -> AsyncIterator[tuple[aio.Server, str]]:
    """The vendor on a port of this machine, and its url, until the test ends."""
    server = aio.server()
    server.add_generic_rpc_handlers((vendor.handlers(),))
    port = server.add_insecure_port("127.0.0.1:0")
    await server.start()
    yield server, f"http://127.0.0.1:{port}"
    await server.stop(None)
