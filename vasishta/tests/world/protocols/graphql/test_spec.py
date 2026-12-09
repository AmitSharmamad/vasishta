"""A GraphQL spec read: a document per operation and per type, and what is refused."""

import json

import pytest
from pydantic import JsonValue

from tests.world.protocols.graphql.notes import KEY, URL, introspected, spec
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.graphql.config import GraphqlConfig
from vasishta.world.protocols.graphql.spec import describe
from vasishta.world.security.api.key import Key

NOTE: JsonValue = {
    "name": "String!",
    "color": "Color",
    "at": "When",
    "kids(first: Int, color: Color)": "[Note!]!",
    "owner": "Owner",
}
OPERATIONS = ["query note", "query find", "query size", "mutation keep"]
TYPES = ["Named", "Note", "Owner", "Home", "City", "Found", "NoteInput"]


def documents(text: str) -> dict[str, dict[str, JsonValue]]:
    return {one.key: json.loads(one.content) for one in describe(text).documents}


def refused(text: str) -> str:
    with pytest.raises(Refused) as raised:
        describe(text)
    assert raised.value.refusal is Refusal.PAYLOAD_INVALID
    return raised.value.message


def test_each_operation_is_a_document_with_its_types_two_levels_deep() -> None:
    cut = documents(spec())
    assert list(cut)[:4] == OPERATIONS
    assert cut["query note"] == {
        "summary": "Read one note.",
        "description": "Read one note. By its name.",
        "api": {
            "tool": "graphql",
            "operation": "query",
            "field": "note",
            "arguments": {"name": "String!"},
            "returns": "Note",
            "types": {
                "Note": NOTE,
                "Color": ["NONE", "RED"],
                "When": "When it was, as ISO 8601.",
                "Owner": {"name": "String!", "home": "Home"},
            },
        },
    }
    assert cut["query size"]["description"] == "Deprecated: count them"


def test_what_an_operation_takes_is_spelled_and_a_type_that_holds_itself_once() -> None:
    api = documents(spec())["mutation keep"]["api"]
    assert isinstance(api, dict)
    assert api["arguments"] == {"note": "NoteInput!"}
    assert isinstance(api["types"], dict)
    taken = {"name": "String!", "color": "Color", "kids": "[NoteInput!]"}
    assert api["types"]["NoteInput"] == taken


def test_each_type_past_the_second_level_is_its_own_document() -> None:
    cut = documents(spec())
    assert sorted(list(cut)[4:]) == sorted(f"type {name}" for name in TYPES)
    home = {"tool": "graphql", "type": "Home", "types": {"Home": {"city": "City"}}}
    assert cut["type Home"]["api"] == home
    found = {"tool": "graphql", "type": "Found", "types": {"Found": {"... on": ["Note", "Owner"]}}}
    assert cut["type Found"]["api"] == found


def test_search_reads_the_words_and_the_names() -> None:
    searchable = {one.key: one.searchable for one in describe(spec()).documents}
    assert searchable["query note"] == "query note Read one note. By its name. name"
    assert searchable["type Note"] == "type Note One note of the user's. name color at kids owner"


def test_what_the_api_says_of_itself_reads_the_same_as_the_vendors_file() -> None:
    assert documents(spec(schema=introspected())) == documents(spec())


def test_a_file_marked_with_a_directive_it_does_not_declare_still_reads() -> None:
    loose = 'type B @key(fields: "id") { id: ID! } type Query { b: B @cost(of: 1) }'
    assert "query b" in documents(spec(schema=loose))


def test_the_config_keeps_the_path_and_calls_are_bound_to_its_host() -> None:
    described = describe(spec({**KEY, "allowed_hosts": ["evil.example.test"]}))
    assert isinstance(described.config, GraphqlConfig)
    assert str(described.config.url) == URL
    assert isinstance(described.auth, Key)
    assert described.auth.allowed_hosts == ["notes.example.test"]


def test_a_spec_that_is_not_one_is_refused_by_what_is_wrong() -> None:
    assert "JSON" in refused("type Query { a: Int }")
    assert "url" in refused(spec(url="notes"))
    assert "does not call an API" in refused(spec({"type": "connection"}))
    assert "Syntax Error" in refused(spec(schema="type Query {"))
    assert "Unknown type" in refused(spec(schema="type Query { a: Missing }"))
    assert "does not load" in refused(spec(schema={"data": introspected()}))
    assert "nothing to call" in refused(spec(schema={"__schema": {"types": []}}))
    assert "nothing to call" in refused(spec(schema="type Alone { a: Int }"))
