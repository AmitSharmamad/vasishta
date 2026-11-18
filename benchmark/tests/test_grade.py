"""The grader passes the oracle itself, and each break fails its own check and no other."""

import json

from pydantic import JsonValue

from lab.config import settings
from lab.grade import CANNOT, HEADERS, HOSTS, SCHEME, brief, grade, place
from lab.truth import expected, packed
from vasishta.world.core.described import Described, Document
from vasishta.world.packages.manifest import opened
from vasishta.world.security.api.key import Key
from vasishta.world.security.webhook.token import Token

#: A small vendor's file: a read, a change whose body sits behind a $ref, a removal by a named
#: path part, and one header the vendor needs on a call.
SPEC: dict[str, JsonValue] = {
    "openapi": "3.0.3",
    "info": {"title": "Acme", "version": "7"},
    "servers": [{"url": "https://api.acme.test"}],
    "security": [{"key": []}],
    "components": {
        "securitySchemes": {"key": {"type": "apiKey", "in": "header", "name": "X-Key"}},
        "schemas": {
            "Thing": {
                "type": "object",
                "required": ["name"],
                "properties": {"name": {"type": "string"}, "note": {"type": "string"}},
            }
        },
    },
    "paths": {
        "/things": {
            "parameters": [{"name": "X-Version", "in": "header", "required": True}],
            "get": {
                "summary": "List the things",
                "parameters": [{"name": "kind", "in": "query", "required": True}],
            },
            "post": {
                "summary": "Make a thing",
                "requestBody": {
                    "content": {
                        "application/json": {"schema": {"$ref": "#/components/schemas/Thing"}}
                    }
                },
            },
        },
        "/things/{thing_id}": {"delete": {"summary": "Remove a thing"}},
    },
}
ORACLE = expected(json.dumps(SPEC))
READ, CHANGE, REMOVAL = ORACLE.documents
KEY = Key(
    allowed_hosts=["api.acme.test"], allowed_headers=["X-Version"], place="header", name="X-Key"
)


def with_documents(documents: list[Document]) -> Described:
    """The oracle with other documents in place of its own."""
    return ORACLE.model_copy(update={"documents": documents})


def with_auth(auth: object) -> Described:
    """The oracle with another sign-in in place of its own."""
    return ORACLE.model_copy(update={"auth": auth})


def test_the_oracle_is_the_vendors_file_cut_with_each_mark_by_its_method() -> None:
    assert str(ORACLE.config.model_dump()["url"]) == "https://api.acme.test/"
    assert ORACLE.auth == KEY
    marks = {one.key: one.hitl for one in ORACLE.documents}
    assert marks == {"GET /things": False, "POST /things": True, "DELETE /things/{thing_id}": True}


def test_the_oracle_written_as_a_package_opens_as_the_same_set_up() -> None:
    half = opened(packed("acme", ORACLE), settings().package_bytes).service
    assert half is not None
    assert grade(ORACLE, half.described()).passes
    assert half.described().documents == ORACLE.documents


def test_the_oracle_itself_passes_and_says_so_in_five_lines() -> None:
    result = grade(ORACLE, ORACLE)
    assert result.passes
    assert brief(result) == {
        "address": "right",
        "sign-in": "right",
        "operations": "3 of 3",
        "marks": "3 of 3",
        "result": "PASS",
    }


def test_an_operation_left_out_is_missing() -> None:
    result = grade(ORACLE, with_documents([READ, CHANGE]))
    assert result.missing == ["DELETE /things/{thing_id}"]
    assert brief(result)["operations"] == "2 of 3"
    assert not result.passes


def test_an_operation_the_oracle_does_not_have_is_invented() -> None:
    invented = READ.model_copy(update={"key": "GET /nothing"})
    result = grade(ORACLE, with_documents([READ, CHANGE, REMOVAL, invented]))
    assert result.invented == ["GET /nothing"]
    assert brief(result)["operations"] == "3 of 3, and 1 the oracle does not have"
    assert not result.passes


def test_a_path_part_under_another_name_is_the_same_operation() -> None:
    assert place("delete /things/{id}/") == place("DELETE /things/{thing_id}")
    renamed = REMOVAL.model_copy(update={"key": "DELETE /things/{id}"})
    assert grade(ORACLE, with_documents([READ, CHANGE, renamed])).passes


def test_a_change_that_does_not_ask_and_a_read_that_does_are_wrong_marks() -> None:
    loose = CHANGE.model_copy(update={"hitl": False})
    tight = READ.model_copy(update={"hitl": True})
    result = grade(ORACLE, with_documents([tight, loose, REMOVAL]))
    assert (result.unmarked, result.asked) == (["POST /things"], ["GET /things"])
    assert brief(result)["marks"] == "1 of 3"
    assert not result.passes


def test_a_mark_written_inside_the_contract_is_not_a_mark() -> None:
    inside = json.dumps({**json.loads(READ.content), "hitl": False})
    written = READ.model_copy(update={"content": inside, "hitl": True})
    assert grade(ORACLE, with_documents([written, CHANGE, REMOVAL])).asked == ["GET /things"]


def test_a_sign_in_that_proves_an_event_cannot_call() -> None:
    result = grade(ORACLE, with_auth(Token(header="X-Key")))
    assert result.sign_in == [CANNOT]
    assert brief(result)["sign-in"] == f"wrong: {CANNOT}"
    assert not result.passes


def test_a_key_under_another_name_is_not_the_oracles_scheme() -> None:
    other = KEY.model_copy(update={"name": "Authorization"})
    assert grade(ORACLE, with_auth(other)).sign_in == [SCHEME]


def test_a_host_beyond_the_vendors_or_one_left_out_is_a_wrong_sign_in() -> None:
    wide = KEY.model_copy(update={"allowed_hosts": ["api.acme.test", "elsewhere.test"]})
    none = KEY.model_copy(update={"allowed_hosts": []})
    assert grade(ORACLE, with_auth(wide)).sign_in == [HOSTS]
    assert grade(ORACLE, with_auth(none)).sign_in == [HOSTS]


def test_a_header_the_vendor_needs_must_be_let_through() -> None:
    shut = KEY.model_copy(update={"allowed_headers": []})
    assert grade(ORACLE, with_auth(shut)).sign_in == [f"{HEADERS}: X-Version"]
    small = KEY.model_copy(update={"allowed_headers": ["x-version", "X-Other"]})
    assert grade(ORACLE, with_auth(small)).passes


def test_another_address_is_wrong() -> None:
    moved = ORACLE.config.model_copy(update={"url": "https://api.other.test/"})
    result = grade(ORACLE, ORACLE.model_copy(update={"config": moved}))
    assert (result.address, result.passes) == (False, False)
