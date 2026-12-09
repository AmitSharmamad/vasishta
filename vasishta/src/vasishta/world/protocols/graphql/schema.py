"""A GraphQL schema cut into one document per operation and one per type a call may go into."""

from typing import cast

from graphql import (
    GraphQLArgument,
    GraphQLEnumType,
    GraphQLError,
    GraphQLField,
    GraphQLInputObjectType,
    GraphQLInterfaceType,
    GraphQLNamedType,
    GraphQLObjectType,
    GraphQLScalarType,
    GraphQLSchema,
    GraphQLUnionType,
    IntrospectionQuery,
    build_client_schema,
    build_schema,
    get_named_type,
    is_introspection_type,
    is_specified_scalar_type,
)
from pydantic import BaseModel, JsonValue

from vasishta.world.core.described import Document
from vasishta.world.core.refusals import Refusal, Refused

#: How far an operation's document spells its types: its arguments' and reply's own, and those
#: their fields name. One level more is five to ten times the text on two large vendors' schemas.
DEEP = 2
Fielded = GraphQLObjectType | GraphQLInterfaceType | GraphQLInputObjectType


class Content(BaseModel):
    """What a document holds for the agent: the words and the call shape, as JSON in the row."""

    model_config = {"frozen": True}

    summary: str
    description: str
    api: dict[str, JsonValue]


def load(given: str | dict[str, JsonValue]) -> GraphQLSchema:
    """The schema from the vendor's file or from what its API says of itself.

    A file is not held to GraphQL's own rules: vendors leave out the directives they mark it with.
    """
    try:
        if isinstance(given, str):
            return build_schema(given, assume_valid_sdl=True)
        return build_client_schema(cast("IntrospectionQuery", given))
    except (GraphQLError, TypeError, KeyError) as error:
        raise Refused(Refusal.PAYLOAD_INVALID, f"the schema does not load: {error}") from error


def arguments(args: dict[str, GraphQLArgument]) -> dict[str, JsonValue]:
    return {name: str(one.type) for name, one in args.items()}


def fields(kind: Fielded) -> dict[str, JsonValue]:
    """Each field with its type as GraphQL writes it, and beside its name what it takes."""
    shown: dict[str, JsonValue] = {}
    for name, field in kind.fields.items():
        takes = arguments(field.args) if isinstance(field, GraphQLField) else {}
        listed = ", ".join(f"{one}: {of}" for one, of in takes.items())
        shown[f"{name}({listed})" if listed else name] = str(field.type)
    return shown


def shape(schema: GraphQLSchema, kind: GraphQLNamedType) -> JsonValue:
    """A type as a call needs it: its fields, its values, or what a scalar of the vendor's is."""
    if isinstance(kind, GraphQLEnumType):
        return list(kind.values)
    if isinstance(kind, GraphQLScalarType):
        return " ".join((kind.description or "any").split())
    shown = fields(kind) if isinstance(kind, Fielded) else {}
    if isinstance(kind, GraphQLUnionType | GraphQLInterfaceType):
        shown["... on"] = [one.name for one in schema.get_possible_types(kind)]
    return shown


def named(kind: GraphQLNamedType) -> list[GraphQLNamedType]:
    """The types a type's fields name, and those their arguments take."""
    if not isinstance(kind, Fielded):
        return []
    found: list[GraphQLNamedType] = []
    for field in kind.fields.values():
        found.append(get_named_type(field.type))
        if isinstance(field, GraphQLField):
            found += [get_named_type(one.type) for one in field.args.values()]
    return found


def types(schema: GraphQLSchema, start: list[GraphQLNamedType], deep: int) -> dict[str, JsonValue]:
    """Each type reached within so many levels, spelled once; enums and scalars one level on."""
    found: dict[str, JsonValue] = {}
    level = start
    for depth in range(deep + 1):
        reached = []
        for kind in level:
            leaf = isinstance(kind, GraphQLEnumType | GraphQLScalarType)
            past = depth == deep and not leaf
            if kind.name in found or is_specified_scalar_type(kind) or past:
                continue
            found[kind.name] = shape(schema, kind)
            reached += named(kind)
        level = reached
    return found


def document(key: str, said: str, api: dict[str, JsonValue], names: list[str]) -> Document:
    description = " ".join(said.split())
    summary = said.strip().partition("\n")[0].strip() or key
    content = Content(summary=summary, description=description, api={"tool": "graphql", **api})
    searchable = " ".join(part for part in [key, description, *names] if part)
    return Document(key=key, searchable=searchable, content=content.model_dump_json())


def called(schema: GraphQLSchema, operation: str, name: str, field: GraphQLField) -> Document:
    """One operation: what it takes, what it answers, and the types of both."""
    api: dict[str, JsonValue] = {"operation": operation, "field": name}
    if field.args:
        api["arguments"] = arguments(field.args)
    api["returns"] = str(field.type)
    taken = [get_named_type(one.type) for one in field.args.values()]
    reached = types(schema, [*taken, get_named_type(field.type)], DEEP)
    if reached:
        api["types"] = reached
    deprecated = f"Deprecated: {field.deprecation_reason}" if field.deprecation_reason else ""
    said = "\n".join(part for part in [field.description, deprecated] if part)
    return document(f"{operation} {name}", said, api, list(field.args))


def typed(schema: GraphQLSchema, kind: GraphQLNamedType) -> Document:
    """One type, for a call that goes deeper than its operation's document."""
    api: dict[str, JsonValue] = {"type": kind.name, "types": types(schema, [kind], 1)}
    names = list(kind.fields) if isinstance(kind, Fielded) else []
    return document(f"type {kind.name}", kind.description or "", api, names)


def cut(schema: GraphQLSchema) -> list[Document]:
    """One document per query and mutation, then one per type with fields; no operation refuses."""
    roots = {"query": schema.query_type, "mutation": schema.mutation_type}
    documents = [
        called(schema, operation, name, field)
        for operation, root in roots.items()
        if root is not None
        for name, field in root.fields.items()
    ]
    if not documents:
        raise Refused(Refusal.PAYLOAD_INVALID, "the schema has no operation; nothing to call")
    apart = [*roots.values(), schema.subscription_type]
    return documents + [
        typed(schema, kind)
        for kind in schema.type_map.values()
        if isinstance(kind, Fielded | GraphQLUnionType)
        and kind not in apart
        and not is_introspection_type(kind)
    ]
