"""A right call passes the check, each kind of wrong call fails it, and no request leaves."""

import httpx
from langchain_core.messages import AIMessage, HumanMessage
from langchain_core.messages.tool import ToolCall
from pydantic import JsonValue

from lab.calls import Local, checked, drawn, first, forms
from lab.truth import operations
from vasishta.world.protocols.rest.openapi import body_schema

#: A small vendor's file: a read that needs a query name and a header, a change whose body
#: takes one of two shapes, a path that is spelled out beside one with a named part, two
#: operations under one summary, and one with none.
VERSION = {"name": "X-Version", "in": "header", "required": True}
SPEC: dict[str, object] = {
    "paths": {
        "/things": {
            "parameters": [VERSION],
            "get": {
                "summary": "List the things",
                "parameters": [
                    {"name": "kind", "in": "query", "required": True},
                    {"name": "limit", "in": "query"},
                ],
            },
            "post": {
                "summary": "Make a thing",
                "requestBody": {
                    "content": {"application/json": {"schema": {"$ref": "#/defs/New"}}}
                },
            },
        },
        "/things/mine": {"get": {"summary": "List my things"}},
        "/things/{thing_id}": {
            "get": {"summary": "Read a thing"},
            "put": {"summary": "Change a thing"},
            "patch": {"summary": "Change a thing"},
            "delete": {},
        },
    },
    "defs": {
        "New": {
            "allOf": [
                {"type": "object", "properties": {"note": {"type": "string"}}},
                {
                    "oneOf": [
                        {"required": ["name"], "properties": {"name": {"type": "string"}}},
                        {"required": ["code"], "properties": {"code": {"type": "string"}}},
                    ]
                },
            ]
        }
    },
}
FOUND = operations(SPEC)
HEADERS: JsonValue = {"X-Version": "1"}


def call(method: str, endpoint: str, **fields: JsonValue) -> dict[str, JsonValue]:
    """A rest call on the service as an agent composes one."""
    return {"service": "acme", "method": method, "endpoint": endpoint, **fields}


def test_a_path_shares_its_own_parameters_with_each_of_its_operations() -> None:
    names = [one["name"] for one in FOUND["GET /things"]["parameters"]]
    assert names == ["X-Version", "kind", "limit"]


def test_tasks_are_drawn_only_from_summaries_that_name_one_operation_alone() -> None:
    tasks = drawn("acme", FOUND, 100)
    assert [one.key for one in tasks] == [
        "GET /things",
        "GET /things/mine",
        "GET /things/{thing_id}",
        "POST /things",
    ]
    assert "On the acme service: List the things." in tasks[0].text


def test_the_draw_is_the_same_every_time_and_no_larger_than_asked() -> None:
    assert drawn("acme", FOUND, 2) == drawn("acme", FOUND, 2)
    assert len(drawn("acme", FOUND, 2)) == 2


def test_a_call_with_all_it_needs_and_nothing_more_is_right() -> None:
    made = call("GET", "/things", query_params={"kind": "red", "limit": 5}, headers=HEADERS)
    assert checked(FOUND, "GET /things", made).right


def test_a_call_for_another_operation_is_not_right() -> None:
    made = call("GET", "/things/mine")
    result = checked(FOUND, "GET /things", made)
    assert result.aimed == "GET /things/mine"
    assert not result.right


def test_a_filled_path_names_the_operation_whose_named_part_it_fills() -> None:
    assert checked(FOUND, "GET /things/{thing_id}", call("GET", "/things/42")).right
    assert checked(FOUND, "GET /things/{thing_id}", call("get", "/things/{id}/")).missing == ["id"]


def test_a_path_that_is_spelled_out_wins_over_one_with_a_named_part() -> None:
    assert checked(FOUND, "GET /things/mine", call("GET", "/things/mine")).right
    assert not checked(FOUND, "GET /things/{thing_id}", call("GET", "/things/mine")).right


def test_a_needed_query_name_or_header_left_out_is_missing() -> None:
    result = checked(FOUND, "GET /things", call("GET", "/things"))
    assert result.missing == ["kind", "X-Version"]
    assert not result.right


def test_a_header_is_found_whatever_its_letters_case() -> None:
    made = call("GET", "/things", query_params={"kind": "red"}, headers={"x-version": "1"})
    assert checked(FOUND, "GET /things", made).right


def test_a_query_name_the_vendor_does_not_have_is_unknown() -> None:
    made = call("GET", "/things", query_params={"kind": "red", "colour": "red"}, headers=HEADERS)
    result = checked(FOUND, "GET /things", made)
    assert result.unknown == ["colour"]
    assert not result.right


def test_a_body_may_take_either_shape_the_vendor_allows() -> None:
    shapes = forms(body_schema(FOUND["POST /things"]))
    assert [(sorted(one.required), sorted(one.known)) for one in shapes] == [
        (["name"], ["name", "note"]),
        (["code"], ["code", "note"]),
    ]
    for body in ({"name": "a"}, {"code": "b", "note": "c"}):
        assert checked(
            FOUND, "POST /things", call("POST", "/things", body=body, headers=HEADERS)
        ).right


def test_a_body_that_fits_no_shape_lacks_what_the_nearest_one_needs() -> None:
    made = call("POST", "/things", body={"note": "c"}, headers=HEADERS)
    result = checked(FOUND, "POST /things", made)
    assert result.missing in (["name"], ["code"])
    assert not result.right


def test_a_body_name_the_vendor_does_not_have_is_unknown() -> None:
    made = call("POST", "/things", body={"name": "a", "title": "b"}, headers=HEADERS)
    assert checked(FOUND, "POST /things", made).unknown == ["title"]


def test_no_call_at_all_is_not_right() -> None:
    result = checked(FOUND, "GET /things", None)
    assert (result.aimed, result.right) == (None, False)


def test_the_call_judged_is_the_first_on_the_service_that_the_rest_tool_takes() -> None:
    whole = {"reason": "list them", "method": "GET", "endpoint": "/things"}
    other = ToolCall(id="1", name="rest", args={**whole, "service": "other"})
    search = ToolCall(id="2", name="search", args={"query": "things"})
    unshaped = ToolCall(id="3", name="rest", args={"service": "acme", "method": "GET"})
    mine = ToolCall(id="4", name="rest", args={**whole, "service": "acme"})
    later = ToolCall(id="5", name="rest", args={**whole, "service": "acme", "method": "POST"})
    messages = [
        HumanMessage("go"),
        AIMessage(content="", tool_calls=[other, search]),
        AIMessage(content="", tool_calls=[unshaped]),
        AIMessage(content="", tool_calls=[mine]),
        AIMessage(content="", tool_calls=[later]),
    ]
    assert first(messages, "acme") == {**whole, "service": "acme"}
    assert first(messages, "nobody") is None


async def test_a_request_to_anywhere_but_the_embedder_is_answered_here_and_never_sent() -> None:
    async with httpx.AsyncClient(transport=Local("embedder.test")) as http:
        answer = await http.post("https://api.vendor.test/v1/things", json={"name": "a"})
    assert (answer.status_code, answer.json()) == (200, {})
