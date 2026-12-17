"""A local GraphQL vendor: a small schema, run for real, that remembers what it was sent."""

import json
from collections.abc import Callable
from dataclasses import dataclass, field

from graphql import build_schema, graphql_sync
from pydantic import JsonValue

from tests.world.fakes import Embedder, Receive, Scope, Send, body_of, reply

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
    answer: Answer | None = None

    async def app(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["path"] == "/v1/embeddings":
            await Embedder().app(scope, receive, send)
            return
        assert (scope["method"], scope["path"]) == ("POST", "/graphql")
        raw = scope["headers"]
        assert isinstance(raw, list)
        body = json.loads(await body_of(receive))
        self.seen.append(({k.decode(): v.decode() for k, v in raw}, body))
        await reply(send, *(self.answer or self.run(body)))

    def run(self, body: dict[str, JsonValue]) -> Answer:
        variables = body["variables"]
        assert isinstance(variables, dict)
        query = str(body["query"])
        result = graphql_sync(build_schema(SCHEMA), query, ROOT, variable_values=variables)
        return 200, b"application/json", json.dumps(result.formatted).encode()
