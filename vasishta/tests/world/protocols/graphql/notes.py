"""A local GraphQL vendor: a small schema, run for real, that remembers what it was sent."""

import json
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from uuid import UUID

import httpx
from graphql import build_schema, graphql_sync
from pydantic import HttpUrl, JsonValue

from tests.world.fakes import Embedder, Receive, Scope, Send, body_of, reply
from vasishta.config import load
from vasishta.world.protocols.graphql.call import GraphqlCall
from vasishta.world.protocols.graphql.checks import check
from vasishta.world.protocols.graphql.config import GraphqlConfig
from vasishta.world.protocols.graphql.result import GraphqlResponse, read
from vasishta.world.protocols.graphql.send import build, send
from vasishta.world.security.api.public import Public
from vasishta.world.security.auth import Auth

SCHEMA = '''
"""When it was, as ISO 8601."""
scalar When
enum Color { NONE RED }
interface Named { name: String! }
"""One note of the user's."""
type Note implements Named {
  name: String!
  color: Color
  at: When
  kids(first: Int = 10, color: Color): [Note!]!
  owner: Owner
}
type Owner implements Named { name: String!, home: Home }
type Home { city: City }
type City { name: String }
union Found = Note | Owner
input NoteInput { name: String!, color: Color, kids: [NoteInput!] }
type Query {
  """
  Read one note.
  By its name.
  """
  note(name: String!): Note
  find(text: String): [Found!]!
  size: Int! @deprecated(reason: "count them")
}
type Mutation { "Keep a note." keep(note: NoteInput!): Note }
type Subscription { kept: Note }
'''
URL = "https://notes.example.test/graphql"
KEY: dict[str, JsonValue] = {
    "type": "key",
    "place": "header",
    "name": "authorization",
    "prefix": "token",
}
PUBLIC: dict[str, JsonValue] = {"type": "public"}
Answer = tuple[int, bytes, bytes]


def operation(key: str, *, hitl: bool) -> dict[str, JsonValue]:
    return {"key": key, "searchable": key, "content": "{}", "hitl": hitl}


OPERATIONS = [operation("query note", hitl=False), operation("mutation keep", hitl=True)]


def service_file(
    auth: dict[str, JsonValue] = PUBLIC, documents: list[dict[str, JsonValue]] = OPERATIONS
) -> str:
    """The service file of the notes vendor."""
    made = {
        "config": {"tool": "graphql", "url": URL, "version": "1"},
        "auth": {**auth, "allowed_hosts": ["notes.example.test"]},
        "documents": documents,
    }
    return json.dumps(made)


def note(name: str, **more: JsonValue) -> dict[str, JsonValue]:
    return {"__typename": "Note", "name": name, "kids": [], **more}


def kept(_: object, note: dict[str, JsonValue]) -> dict[str, JsonValue]:
    return {"kids": [], **note}


def named(_: object, name: str) -> dict[str, JsonValue]:
    if name == "nobody":
        message = "no such note"
        raise ValueError(message)
    return note(name, color="RED", owner={"name": "ann"})


ROOT: dict[str, Callable[..., JsonValue]] = {"note": named, "keep": kept}


@dataclass
class Vendor:
    """Runs what it is posted against the schema; an answer set by the test goes out instead."""

    seen: list[tuple[dict[str, str], dict[str, JsonValue]]] = field(default_factory=list)
    methods: list[str] = field(default_factory=list)
    #: The body of the last call, byte for byte.
    raw: bytes = b""
    answer: Answer | None = None

    async def app(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["path"] == "/v1/embeddings":
            await Embedder().app(scope, receive, send)
            return
        self.methods.append(str(scope["method"]))
        assert scope["path"] == "/graphql"
        raw = scope["headers"]
        assert isinstance(raw, list)
        self.raw = await body_of(receive)
        body = json.loads(self.raw)
        self.seen.append(({k.decode(): v.decode() for k, v in raw}, body))
        await reply(send, *(self.answer or self.run(body)))

    def run(self, body: dict[str, JsonValue]) -> Answer:
        variables = body["variables"]
        assert isinstance(variables, dict)
        query = str(body["query"])
        result = graphql_sync(build_schema(SCHEMA), query, ROOT, variable_values=variables)
        return 200, b"application/json", json.dumps(result.formatted).encode()


async def asked(vendor: Vendor, folder: Path, query: str, **parts: object) -> GraphqlResponse:
    """One call through the tool's own steps, to a service that takes no sign-in."""
    call = GraphqlCall.model_validate({"service": "notes", "query": query, **parts})
    service = GraphqlConfig(url=HttpUrl(URL), version="1", hash="h")
    auth = Auth(id=UUID(int=0), kind="api", config=Public(allowed_hosts=["notes.example.test"]))
    config = load().model_copy(update={"files": folder})
    http = httpx.AsyncClient(transport=httpx.ASGITransport(app=vendor.app))
    prepared = check(call, service, auth)
    sent = await send(http, build(http, prepared), prepared.timeouts, config.body_bytes)
    return read(sent, [], config, config.response_chars)
