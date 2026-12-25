"""A small gRPC vendor on a real socket: its .proto text, its spec, its server."""

import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field

import grpc
from google.protobuf.json_format import MessageToDict, ParseDict
from google.protobuf.message_factory import GetMessageClass
from grpc import aio
from pydantic import JsonValue

from vasishta.world.protocols.grpc.descriptors import compiled, pooled

Context = aio.ServicerContext[bytes, bytes]
Told = dict[str, JsonValue]
KEY = {"type": "key", "place": "header", "name": "Authorization", "prefix": "token"}
PUBLIC = {"type": "public"}
#: What an error carries beside its status: a hint, and the details a -bin name holds.
HINTS = (("retry-after", "7"), ("grpc-status-details-bin", b"\x08\x05"))
#: The vendor's .proto file, with a comment on Echo; METHODS is where more are put.
PROTO = """syntax = "proto3";
package notes;
import "google/protobuf/timestamp.proto";
import "google/protobuf/struct.proto";

enum Color {
  NONE = 0;
  RED = 1;
}

message Note {
  string name = 1;
  int64 size = 2;
  Color color = 3;
  bytes raw_data = 4;
  google.protobuf.Timestamp at = 5;
  google.protobuf.Struct free = 6;
  repeated Note kids = 7;
  repeated bytes parts = 8;
  map<string, Note> named = 9;
}

service Notes {
  // Say it back.
  // Word for word.
  rpc Echo(Note) returns (Note);
  rpc List(Note) returns (stream Note);
  rpc Join(stream Note) returns (Note);
  rpc Chat(stream Note) returns (stream Note);
METHODS}
"""


def proto(*more: str) -> str:
    """The vendor's .proto text; more methods by name, each taking a Note and answering one."""
    added = "".join(f"  rpc {name}(Note) returns (Note);\n" for name in more)
    return PROTO.replace("METHODS", added)


def spec(url: str, auth: dict[str, str], *more: str) -> bytes:
    return json.dumps({"url": url, "version": "1", "auth": auth, "proto": proto(*more)}).encode()


Note = GetMessageClass(pooled(compiled(proto())).FindMessageTypeByName("notes.Note"))


#: What comes back for a note of this name where one note should: none, two, or no note at all.
ODD = {"none": [], "two": [b"", b""], "unreadable": [b"\xff\xff"]}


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
    #: Set once a slow answer is being made, and once its caller left before it was ready.
    busy: asyncio.Event = field(default_factory=asyncio.Event)
    left: asyncio.Event = field(default_factory=asyncio.Event)

    async def met(self, asked: str, sent: dict[str, str], context: Context) -> None:
        """What a name stands for before any reply: a refusal, or a wait."""
        if asked == "private" and sent.get("authorization") != "token ghp_abc":
            await context.abort(grpc.StatusCode.UNAUTHENTICATED, "bad credentials")
        if asked == "fail":
            await context.abort(grpc.StatusCode.NOT_FOUND, f"no note for {sent['authorization']}")
        if asked == "nowhere":
            await context.abort(grpc.StatusCode.NOT_FOUND, "no such note")
        if asked in grpc.StatusCode.__members__:
            await context.abort(grpc.StatusCode[asked], "said by the service", HINTS)
        if asked == "slow":
            await self.wait()

    async def wait(self) -> None:
        """A slow answer being made, until it is ready or its caller leaves."""
        self.busy.set()
        try:
            await asyncio.sleep(self.slow_s)
        except asyncio.CancelledError:
            self.left.set()
            raise

    async def answer(
        self, name: str, messages: list[bytes], context: Context
    ) -> AsyncIterator[bytes]:
        sent = {k: str(v) for k, v in context.invocation_metadata() or ()}
        told = [said(raw) for raw in messages]
        self.seen.append((name, sent, told))
        asked = str(told[0].get("name", "")) if told else ""
        await self.met(asked, sent, context)
        for raw in ODD.get(asked, messages):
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

    async def echo(self, raw: bytes, context: Context) -> AsyncIterator[bytes]:
        """Echo: its one note back, or for a note of an odd name what no vendor should send."""
        async for reply in self.answer("Echo", [raw], context):
            yield reply

    async def listed(self, raw: bytes, context: Context) -> AsyncIterator[bytes]:
        async for reply in self.answer("List", [raw], context):
            yield reply

    def handlers(self) -> grpc.GenericRpcHandler:
        return grpc.method_handlers_generic_handler(
            "notes.Notes",
            {
                "Echo": grpc.unary_stream_rpc_method_handler(self.echo),
                "Later": grpc.unary_stream_rpc_method_handler(self.echo),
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
