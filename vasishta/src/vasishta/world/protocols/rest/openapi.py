"""An OpenAPI 3.1 spec cut into one document per operation, each the contract a call needs."""

import json
import string

import yaml
from pydantic import BaseModel, JsonValue

from vasishta.world.core.described import Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.rest.references import gate, inline

METHODS = ("get", "put", "post", "delete", "patch", "head", "options")
TYPES = frozenset({"string", "number", "integer", "boolean", "null"})
PARTS = ("path_params", "query", "body")


class Content(BaseModel):
    """What a document holds for the agent: the words and the call shape, as JSON in the row."""

    model_config = {"frozen": True}

    summary: str
    description: str
    api: dict[str, JsonValue]


def parse(text: str) -> dict[str, object]:
    """JSON when it looks like JSON, YAML otherwise; anything but a mapping is refused."""
    try:
        loaded = json.loads(text) if text.lstrip().startswith("{") else yaml.safe_load(text)
    except (ValueError, yaml.YAMLError) as error:
        raise Refused(Refusal.PAYLOAD_INVALID, f"the spec does not parse: {error}") from error
    if not isinstance(loaded, dict):
        raise Refused(Refusal.PAYLOAD_INVALID, "the spec is not a document")
    return loaded


def admit(text: str) -> dict[str, object]:
    """The spec, once it is OpenAPI 3.1 with paths and every $ref local and resolvable."""
    spec = parse(text)
    version = str(spec.get("openapi", ""))
    if not version.startswith("3.1"):
        message = f"only OpenAPI 3.1 is supported, got '{version}'; convert the spec first"
        raise Refused(Refusal.PAYLOAD_INVALID, message)
    paths = spec.get("paths")
    if not isinstance(paths, dict) or not paths:
        raise Refused(Refusal.PAYLOAD_INVALID, "the spec has no paths; nothing to call")
    gate(spec)
    return spec


def required_key(name: str, required: object) -> str:
    return name if required else f"{name}?"


def fold(schema: dict[str, object]) -> dict[str, object]:
    """Every allOf branch flattened into one object of properties and required names."""
    found = schema.get("allOf")
    branches = [b for b in found if isinstance(b, dict)] if isinstance(found, list) else []
    if not branches:
        return schema
    properties: dict[str, object] = {}
    required: list[object] = []
    for branch in branches:
        folded = fold(branch)
        found_properties, found_required = folded.get("properties"), folded.get("required")
        if isinstance(found_properties, dict):
            properties.update(found_properties)
        if isinstance(found_required, list):
            required.extend(found_required)
    rest = {k: v for k, v in schema.items() if k != "allOf"}
    return {**rest, "type": "object", "properties": properties, "required": required}


def json_type(schema: object) -> JsonValue:
    """A schema as the shape a call needs: a type word, an object of fields, [item], or members."""
    if not isinstance(schema, dict):
        return "any"
    schema = fold(schema)
    variants = schema.get("oneOf") or schema.get("anyOf")
    if isinstance(variants, list):
        return [json_type(v) for v in variants]
    members = schema.get("enum")
    return list(members) if isinstance(members, list) else typed(schema)


def typed(schema: dict[str, object]) -> JsonValue:
    kind = schema.get("type")
    if kind == "array":
        return [json_type(schema.get("items") or {})]
    properties = schema.get("properties")
    if isinstance(properties, dict) and properties:
        required = schema.get("required") or []
        names = required if isinstance(required, list) else []
        return {required_key(n, n in names): json_type(inner) for n, inner in properties.items()}
    return mapping_or_word(schema, kind)


def mapping_or_word(schema: dict[str, object], kind: object) -> JsonValue:
    extra = schema.get("additionalProperties")
    if isinstance(extra, dict):
        return {"[key]": json_type(extra)}
    if kind == "object" or extra is True:
        return {}
    return kind if isinstance(kind, str) and kind in TYPES else "any"


def placeholders(path: str) -> list[str]:
    try:
        return [name for _, name, _, _ in string.Formatter().parse(path) if name is not None]
    except ValueError as error:
        raise Refused(Refusal.PAYLOAD_INVALID, f"malformed path {path}: {error}") from error


def body_schema(operation: dict[str, object]) -> object:
    content = operation.get("requestBody")
    media = content.get("content") if isinstance(content, dict) else None
    if not isinstance(media, dict) or not media:
        return None
    chosen = media.get("application/json") or next(iter(media.values()))
    return chosen.get("schema") if isinstance(chosen, dict) else None


def contract(key: str, operation: dict[str, object], params: list[object]) -> dict[str, JsonValue]:
    """Method, path, and the request shape as JSON types; prose, responses and examples dropped."""
    method, _, path = key.partition(" ")
    named = {p["name"]: p for p in params if isinstance(p, dict) and isinstance(p.get("name"), str)}
    api: dict[str, JsonValue] = {"method": method, "path": path}
    path_params = {
        name: json_type(named[name].get("schema")) if name in named else "string"
        for name in placeholders(path)
    }
    if path_params:
        api["path_params"] = path_params
    query = {
        required_key(name, p.get("required")): json_type(p.get("schema"))
        for name, p in named.items()
        if p.get("in") == "query"
    }
    if query:
        api["query"] = query
    body = json_type(body_schema(operation)) if body_schema(operation) is not None else None
    if body is not None and body != "any":
        api["body"] = body
    return api


def words(operation: dict[str, object], params: list[object], api: dict[str, JsonValue]) -> str:
    """What search matches on: the summary, the description, the names a call would use."""
    names = [str(p["name"]) for p in params if isinstance(p, dict) and "name" in p]
    body = api.get("body")
    fields = [name.rstrip("?") for name in body] if isinstance(body, dict) else []
    summary = str(operation.get("summary") or "")
    description = str(operation.get("description") or "")
    return " ".join(part for part in [summary, description, *names, *fields] if part)


def document(key: str, operation: dict[str, object], params: list[object]) -> Document:
    api = contract(key, operation, params)
    summary = str(operation.get("summary") or "")
    description = str(operation.get("description") or "")
    content = Content(summary=summary, description=description, api=api)
    searchable = f"{key} {words(operation, params, api)}".strip()
    return Document(key=key, searchable=searchable, content=content.model_dump_json())


def cut(spec: dict[str, object]) -> list[Document]:
    """One document per operation, in the spec's order, with every $ref inlined."""
    paths = inline(spec, spec.get("paths"))
    if not isinstance(paths, dict):
        raise Refused(Refusal.PAYLOAD_INVALID, "paths is not a mapping")
    documents: list[Document] = []
    for path, item in paths.items():
        if not isinstance(item, dict) or not str(path).startswith("/"):
            raise Refused(Refusal.PAYLOAD_INVALID, f"path {path} is not a path item")
        item_params = item.get("parameters") or []
        for method in METHODS:
            operation = item.get(method)
            if isinstance(operation, dict):
                params = [*item_params, *(operation.get("parameters") or [])]
                documents.append(document(f"{method.upper()} {path}", operation, params))
    return documents
