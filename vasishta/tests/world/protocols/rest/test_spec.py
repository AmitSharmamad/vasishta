"""Describing a REST service: every security scheme a spec can declare, and what is refused."""

import json

import pytest

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.rest.spec import describe


def spec(security: dict[str, object] | None, **extra: object) -> str:
    document: dict[str, object] = {
        "openapi": "3.1.0",
        "info": {"version": "3"},
        "servers": [{"url": "https://api.example.test"}],
        "paths": {"/a": {"get": {"summary": "A"}, "put": {}}},
        **extra,
    }
    if security is not None:
        document["components"] = {"securitySchemes": {"main": security}}
        document["security"] = [{"main": []}]
    return json.dumps(document)


def test_the_config_the_auth_and_the_documents() -> None:
    described = describe(spec(None))
    assert str(described.config.model_dump()["url"]) == "https://api.example.test/"
    assert described.config.model_dump()["version"] == "3"
    assert described.auth.type == "public"
    assert [p.key for p in described.documents] == ["GET /a", "PUT /a"]


@pytest.mark.parametrize(
    ("security", "expected"),
    [
        ({"type": "http", "scheme": "bearer"}, {"type": "key", "name": "Authorization"}),
        ({"type": "http", "scheme": "basic"}, {"type": "basic"}),
        ({"type": "apiKey", "in": "query", "name": "token"}, {"type": "key", "place": "query"}),
        (
            {
                "type": "oauth2",
                "flows": {"clientCredentials": {"tokenUrl": "https://id.example.test/token"}},
            },
            {"type": "oauth", "grant": "client_credentials"},
        ),
    ],
)
def test_each_declared_scheme_becomes_ours(
    security: dict[str, object], expected: dict[str, object]
) -> None:
    auth = describe(spec(security)).auth.model_dump()
    assert {key: auth[key] for key in expected} == expected
    assert auth["allowed_hosts"] == ["api.example.test"]


@pytest.mark.parametrize(
    "security",
    [
        {"type": "http", "scheme": "digest"},
        {"type": "apiKey", "in": "cookie", "name": "session"},
        {"type": "oauth2", "flows": {"implicit": {"authorizationUrl": "https://x"}}},
        {"type": "openIdConnect", "openIdConnectUrl": "https://x"},
    ],
)
def test_a_scheme_we_cannot_call_is_refused(security: dict[str, object]) -> None:
    with pytest.raises(Refused) as refused:
        describe(spec(security))
    assert refused.value.refusal is Refusal.PAYLOAD_INVALID


def test_a_requirement_naming_an_undeclared_scheme_is_refused() -> None:
    text = spec({"type": "http", "scheme": "bearer"}).replace('[{"main": []}]', '[{"other": []}]')
    with pytest.raises(Refused):
        describe(text)


def test_the_first_declared_scheme_is_used_when_nothing_requires_one() -> None:
    text = spec({"type": "http", "scheme": "basic"}).replace('"security": [{"main": []}]', '"x": 1')
    assert describe(text).auth.type == "basic"


def test_a_document_holds_the_words_and_the_call_shape_as_json() -> None:
    paths = {
        "/things/{id}": {
            "put": {
                "summary": "Replace a thing",
                "description": "Whole replacement.",
                "parameters": [
                    {"name": "id", "in": "path", "required": True, "schema": {"type": "string"}},
                    {"name": "dry", "in": "query", "schema": {"type": "boolean"}},
                ],
                "requestBody": {
                    "content": {
                        "application/json": {
                            "schema": {
                                "type": "object",
                                "required": ["name"],
                                "properties": {"name": {"type": "string"}},
                            }
                        }
                    }
                },
            }
        }
    }
    document = describe(spec(None, paths=paths)).documents[0]
    assert document.key == "PUT /things/{id}"
    assert json.loads(document.content) == {
        "summary": "Replace a thing",
        "description": "Whole replacement.",
        "api": {
            "method": "PUT",
            "path": "/things/{id}",
            "path_params": {"id": "string"},
            "query": {"dry?": "boolean"},
            "body": {"name": "string"},
        },
    }
