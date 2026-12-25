"""Every rule the two GraphQL specifications, September 2026, set for a client: a test each."""

import json
from pathlib import Path

import pytest
from pydantic import JsonValue, ValidationError

from tests.world.protocols.graphql.notes import Vendor, asked
from vasishta.world.core.refusals import Refused

JSON = b"application/json"
GRAPHQL = b"application/graphql-response+json"
KEEP = "mutation($note: NoteInput!) { keep(note: $note) { name color } }"
ERROR: dict[str, JsonValue] = {
    "message": "no such note",
    "locations": [{"line": 1, "column": 3}],
    "path": ["note", 0, "name"],
    "extensions": {"code": "NOT_FOUND"},
}
#: What the specification's own reference client, graphql-http 1.23.3, sends for one call.
REFERENCE = (
    '{"query":"mutation($note: NoteInput!) { keep(note: $note) { name color } }",'
    '"variables":{"note":{"name":"é 💩","color":null,"kids":[]}}}'
)


@pytest.fixture
def vendor() -> Vendor:
    return Vendor()


def answering(vendor: Vendor, answer: JsonValue, status: int = 200, kind: bytes = GRAPHQL) -> None:
    vendor.answer = (status, kind, json.dumps(answer, ensure_ascii=False).encode())


# https://http-spec.graphql.org/September2026/#sec-Accept
async def test_accept_names_graphqls_own_answer_and_json_after_it(
    vendor: Vendor, folder: Path
) -> None:
    await asked(vendor, folder, "{ size }")
    headers, _ = vendor.seen[0]
    assert headers["accept"] == "application/graphql-response+json, application/json;q=0.9"


# https://http-spec.graphql.org/September2026/#sec-POST
async def test_a_call_is_json_in_utf8_and_says_so(vendor: Vendor, folder: Path) -> None:
    await asked(vendor, folder, '{ note(name: "é 💩") { name } }')
    headers, _ = vendor.seen[0]
    assert headers["content-type"] == "application/json"
    assert '\\"é 💩\\"' in vendor.raw.decode("utf-8")


# https://http-spec.graphql.org/September2026/#sec-POST
@pytest.mark.parametrize("kind", ["application/x-www-form-urlencoded", "multipart/form-data"])
async def test_a_body_of_another_type_is_refused_not_sent(
    vendor: Vendor, folder: Path, kind: str
) -> None:
    with pytest.raises(Refused, match="goes as application/json"):
        await asked(vendor, folder, "{ size }", headers={"Content-Type": kind})
    assert vendor.seen == []


# https://http-spec.graphql.org/September2026/#sec-GET
async def test_a_mutation_goes_by_post(vendor: Vendor, folder: Path) -> None:
    await asked(vendor, folder, KEEP, variables={"note": {"name": "a"}})
    assert vendor.methods == ["POST"]


# https://http-spec.graphql.org/September2026/#sec-JSON-Encoding
async def test_a_body_holds_only_names_the_specification_gives(
    vendor: Vendor, folder: Path
) -> None:
    await asked(vendor, folder, "{ size }")
    _, body = vendor.seen[0]
    assert body == {"query": "{ size }", "variables": {}}


# https://http-spec.graphql.org/September2026/#sec-GraphQL-over-HTTP-Request
async def test_the_document_goes_as_it_was_written(vendor: Vendor, folder: Path) -> None:
    written = '# why\r\nquery Q { note(name: """\n  a\n""",) { name, } }'
    await asked(vendor, folder, written)
    _, body = vendor.seen[0]
    assert body["query"] == written


# https://spec.graphql.org/September2026/#sec-Null-Value
async def test_a_null_variable_and_a_missing_one_stay_apart(vendor: Vendor, folder: Path) -> None:
    await asked(vendor, folder, KEEP, variables={"note": {"name": "a", "color": None}})
    await asked(vendor, folder, KEEP, variables={"note": {"name": "a"}})
    assert [body["variables"] for _, body in vendor.seen] == [
        {"note": {"name": "a", "color": None}},
        {"note": {"name": "a"}},
    ]


async def test_a_call_says_what_the_reference_client_says(vendor: Vendor, folder: Path) -> None:
    note: JsonValue = {"name": "é 💩", "color": None, "kids": []}
    await asked(vendor, folder, KEEP, variables={"note": note})
    assert vendor.raw.decode() == REFERENCE


# https://spec.graphql.org/September2026/#sec-Document
@pytest.mark.parametrize("query", ["{ note ", "{ f() }", "{ f(a: 007) }", '"why" { size }'])
async def test_a_text_outside_the_grammar_is_refused(
    vendor: Vendor, folder: Path, query: str
) -> None:
    with pytest.raises(ValidationError, match="does not parse"):
        await asked(vendor, folder, query)


# https://spec.graphql.org/September2026/#sec-Descriptions
# https://spec.graphql.org/September2026/#sec-Selection-Sets
@pytest.mark.parametrize("query", ['"why" query Q { size }', '{ note(name: "a") { } }'])
async def test_the_grammars_latest_forms_are_taken(
    vendor: Vendor, folder: Path, query: str
) -> None:
    await asked(vendor, folder, query)
    _, body = vendor.seen[0]
    assert body["query"] == query


# https://spec.graphql.org/September2026/#sec-Executing-Requests
async def test_two_operations_are_refused_since_a_call_names_none(
    vendor: Vendor, folder: Path
) -> None:
    with pytest.raises(ValidationError, match="this holds 2"):
        await asked(vendor, folder, "query A { size } query B { size }")


# https://http-spec.graphql.org/September2026/#sec-Overview
async def test_a_subscription_is_refused_since_http_has_no_rule_for_it(
    vendor: Vendor, folder: Path
) -> None:
    with pytest.raises(ValidationError, match="a subscription cannot be called"):
        await asked(vendor, folder, "subscription { kept { name } }")


# https://http-spec.graphql.org/September2026/#sec-Status-Codes
@pytest.mark.parametrize("status", [200, 294, 400, 422, 500])
async def test_graphqls_own_answer_is_read_whatever_the_status(
    vendor: Vendor, folder: Path, status: int
) -> None:
    answering(vendor, {"data": {"size": 1}, "errors": [ERROR]}, status)
    came = await asked(vendor, folder, "{ size }")
    assert (came.status, came.data, came.errors) == (status, {"size": 1}, [ERROR])
    assert not came.failed


# https://http-spec.graphql.org/September2026/#sec-Body
async def test_an_older_servers_json_is_read_too(vendor: Vendor, folder: Path) -> None:
    answering(vendor, {"data": {"size": 1}}, kind=JSON)
    assert (await asked(vendor, folder, "{ size }")).data == {"size": 1}


# https://http-spec.graphql.org/September2026/#sec-Media-Types
async def test_an_answer_that_names_no_encoding_is_utf8(vendor: Vendor, folder: Path) -> None:
    answering(vendor, {"data": {"name": "é 💩"}})
    assert (await asked(vendor, folder, "{ size }")).data == {"name": "é 💩"}


# https://spec.graphql.org/September2026/#sec-Request-Error-Result
# https://spec.graphql.org/September2026/#sec-Execution-Result
async def test_nothing_ran_and_it_ran_and_failed_are_told_apart(
    vendor: Vendor, folder: Path
) -> None:
    answering(vendor, {"errors": [ERROR]})
    refused = json.loads((await asked(vendor, folder, "{ size }")).model_dump_json())
    answering(vendor, {"data": None, "errors": [ERROR]})
    ran = json.loads((await asked(vendor, folder, "{ size }")).model_dump_json())
    assert "data" not in refused
    assert ran["data"] is None


# https://spec.graphql.org/September2026/#sec-Errors
async def test_an_error_comes_whole_with_its_place_and_its_path(
    vendor: Vendor, folder: Path
) -> None:
    answering(vendor, {"errors": [ERROR, ERROR]})
    assert (await asked(vendor, folder, "{ size }")).errors == [ERROR, ERROR]


# https://spec.graphql.org/September2026/#sec-Handling-Execution-Errors
async def test_data_with_errors_beside_it_is_no_failure(vendor: Vendor, folder: Path) -> None:
    answering(vendor, {"data": {"notes": [{"name": None}]}, "errors": [ERROR]}, 294)
    came = await asked(vendor, folder, "{ size }")
    assert (came.failed, came.data) == (False, {"notes": [{"name": None}]})


# https://spec.graphql.org/September2026/#sec-Extensions
async def test_extensions_come_as_they_are(vendor: Vendor, folder: Path) -> None:
    answering(vendor, {"data": {"size": 1}, "extensions": {"cost": 3}})
    assert (await asked(vendor, folder, "{ size }")).extensions == {"cost": 3}


# https://spec.graphql.org/September2026/#sec-Additional-Entries
async def test_an_entry_the_specification_does_not_name_changes_no_other(
    vendor: Vendor, folder: Path
) -> None:
    answering(vendor, {"data": {"size": 1}, "hasNext": False})
    came = await asked(vendor, folder, "{ size }")
    assert (came.data, came.errors, came.failed) == ({"size": 1}, [], False)
    assert came.body == {"hasNext": False}


# https://spec.graphql.org/September2026/#sec-Serialized-Map-Ordering
async def test_fields_keep_the_order_they_came_in(vendor: Vendor, folder: Path) -> None:
    answering(vendor, {"data": {"z": 1, "a": {"y": 2, "b": 3}}})
    shown = (await asked(vendor, folder, "{ size }")).model_dump_json()
    assert '"data":{"z":1,"a":{"y":2,"b":3}}' in shown
