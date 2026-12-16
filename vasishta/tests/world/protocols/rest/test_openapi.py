"""A spec is admitted, its refs inlined, and cut into one contract per operation."""

import json

import pytest

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.rest.openapi import admit, cut, json_type
from vasishta.world.protocols.rest.references import inline

SPEC: dict[str, object] = {
    "openapi": "3.1.0",
    "info": {"title": "Example", "version": "2"},
    "servers": [{"url": "https://api.example.test"}],
    "paths": {
        "/repos/{owner}/{repo}/hooks": {
            "parameters": [{"name": "owner", "in": "path", "schema": {"type": "string"}}],
            "get": {
                "summary": "List hooks",
                "parameters": [
                    {"name": "repo", "in": "path", "schema": {"type": "string"}},
                    {"name": "per_page", "in": "query", "schema": {"type": "integer"}},
                ],
            },
            "post": {
                "summary": "Create a hook",
                "description": "Makes a webhook.",
                "requestBody": {
                    "content": {
                        "application/json": {"schema": {"$ref": "#/components/schemas/Hook"}}
                    }
                },
            },
        }
    },
    "components": {
        "schemas": {
            "Hook": {
                "type": "object",
                "required": ["url"],
                "properties": {
                    "url": {"type": "string"},
                    "events": {"type": "array", "items": {"type": "string"}},
                    "active": {"type": "boolean"},
                    "parent": {"$ref": "#/components/schemas/Hook"},
                },
            }
        }
    },
}


def test_json_and_yaml_are_both_admitted() -> None:
    assert admit(json.dumps(SPEC))["info"] == {"title": "Example", "version": "2"}
    yaml_text = "openapi: 3.1.0\ninfo: {version: '1'}\npaths:\n  /x:\n    get: {summary: X}\n"
    paths = admit(yaml_text)["paths"]
    assert isinstance(paths, dict)
    assert "/x" in paths


@pytest.mark.parametrize(
    "text",
    [
        "not: a: spec",
        json.dumps({"swagger": "2.0", "paths": {"/x": {}}}),
        json.dumps({"openapi": "3.0.3", "paths": {"/x": {"get": {}}}}),
        json.dumps({"openapi": "3.1.0", "paths": {}}),
        json.dumps({"openapi": "3.1.0", "paths": {"/x": {"get": {"$ref": "other.json#/a"}}}}),
    ],
)
def test_what_is_not_an_openapi_3_1_document_is_refused(text: str) -> None:
    with pytest.raises(Refused) as refused:
        admit(text)
    assert refused.value.refusal is Refusal.PAYLOAD_INVALID


def test_a_cycle_is_cut_not_refused() -> None:
    hook = inline(SPEC, {"$ref": "#/components/schemas/Hook"})
    assert isinstance(hook, dict)
    assert "cyclic" in hook["properties"]["parent"]["$comment"]


def test_one_document_per_operation_with_its_contract() -> None:
    documents = cut(SPEC)
    assert [p.key for p in documents] == [
        "GET /repos/{owner}/{repo}/hooks",
        "POST /repos/{owner}/{repo}/hooks",
    ]
    listed = json.loads(documents[0].content)
    assert listed["summary"] == "List hooks"
    assert listed["api"]["path_params"] == {"owner": "string", "repo": "string"}
    assert listed["api"]["query"] == {"per_page?": "integer"}
    created = json.loads(documents[1].content)
    assert created["description"] == "Makes a webhook."
    assert created["api"]["body"] == {
        "url": "string",
        "events?": ["string"],
        "active?": "boolean",
        "parent?": {},
    }
    assert (
        documents[0].searchable == "GET /repos/{owner}/{repo}/hooks List hooks owner repo per_page"
    )
    assert documents[1].searchable == (
        "POST /repos/{owner}/{repo}/hooks Create a hook Makes a webhook."
        " owner url events active parent"
    )
    assert all(p.hitl for p in documents)  # a spec declares no flag, so the shape's default holds


def test_types_are_written_the_way_a_call_needs_them() -> None:
    assert json_type({"type": "string", "enum": ["a", "b"]}) == ["a", "b"]
    assert json_type({"oneOf": [{"type": "string"}, {"type": "null"}]}) == ["string", "null"]
    assert json_type({"type": "object", "additionalProperties": {"type": "integer"}}) == {
        "[key]": "integer"
    }
    folded = json_type(
        {
            "allOf": [
                {"type": "object", "properties": {"a": {"type": "string"}}, "required": ["a"]},
                {"type": "object", "properties": {"b": {"type": "number"}}},
            ]
        }
    )
    assert folded == {"a": "string", "b?": "number"}
    assert json_type({"format": "date"}) == "any"


def test_a_path_that_does_not_parse_and_paths_that_are_no_mapping_are_refused() -> None:
    with pytest.raises(Refused, match="malformed path"):
        cut({"paths": {"/a/{id": {"get": {"summary": "A"}}}})
    with pytest.raises(Refused, match="not a mapping"):
        cut({"paths": ["/a"]})


def test_a_schema_that_is_none_is_any() -> None:
    assert json_type(None) == "any"
