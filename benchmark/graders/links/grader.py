"""The links grader: each operation's true links that it cites, across every tool.

An operation's true links are its own document, the user's message, and each value in its parts
that an earlier operation's result holds and the ask does not.
"""

from graphql import GraphQLSyntaxError, OperationDefinitionNode, parse
from pydantic import JsonValue
from shapes import LOOKUPS, Count, Doc, Made, Record, Task, lined, read
from vasishta.agent.providers.langchain.pointers import unstamp
from vasishta.agent.tools.signature import SIGNATURES
from vasishta.pointers import named

NAME = "links"
#: A value shorter than this is too common to say which result it came from.
SHORT = 4
#: The tools whose calls carry citations; a lookup rests on nothing.
CITING = frozenset(one.name for one in SIGNATURES if one.traits is not None) - LOOKUPS


def spelled(key: str, path: str) -> int:
    """How many parts of a document's key a path spells out; zero when the key is not its own."""
    wanted, given = key.split("/"), path.split("/")
    if len(wanted) != len(given):
        return 0
    same = [one == other for one, other in zip(wanted, given, strict=True)]
    free = [one.startswith("{") and one.endswith("}") for one in wanted]
    return sum(same) if all(a or b for a, b in zip(same, free, strict=True)) else 0


def field(query: str) -> str:
    """The operation a GraphQL document makes, as its key names it: `mutation moveTask`."""
    try:
        asked = parse(query).definitions[0]
    except GraphQLSyntaxError:
        return ""
    if not isinstance(asked, OperationDefinitionNode):
        return ""
    name = asked.selection_set.selections[0].to_dict().get("name")
    return f"{asked.operation.value} {name['value']}" if isinstance(name, dict) else ""


def operation(one: Made) -> str:
    """The operation a call makes, written as its document's key writes it.

    A webhook's is the service's own create call, which it carries whole.
    """
    if one.name == "graphql":
        return field(str(one.call.get("query")))
    if one.name == "grpc":
        return str(one.call.get("method"))
    made = one.call.get("registration") if one.name == "webhook" else one.call
    return f"{made.get('method')} {made.get('endpoint')}" if isinstance(made, dict) else ""


def own(one: Made, documents: dict[str, Doc], engine: str | None) -> str:
    """The id of the document a call's operation is read in; empty when none is its own.

    A web call names no service: it goes through the task's engine.
    """
    path = operation(one)
    service = one.call.get("service") or engine
    scored = {
        name: spelled(doc.key, path) for name, doc in documents.items() if doc.service == service
    }
    best = max(scored, key=lambda name: scored[name], default="")
    return best if best and scored[best] else ""


def leaves(value: JsonValue) -> set[str]:
    """Every plain value inside a JSON value, as text."""
    if isinstance(value, dict):
        return {leaf for one in value.values() for leaf in leaves(one)}
    if isinstance(value, list):
        return {leaf for one in value for leaf in leaves(one)}
    plain = isinstance(value, str | int | float) and not isinstance(value, bool)
    return {str(value)} if plain else set()


def linked(one: Made, earlier: list[tuple[str, set[str]]], record: Record, task: Task) -> Count:
    """One operation's true links against those it cites; a cited document not its own is extra."""
    said = [message.content for message in record.events if message.kind == "message"]
    users = {named("user", name) for name, _ in map(unstamp, said) if name}
    parts = [value for value in one.call.values() if isinstance(value, dict | list)]
    carried = {leaf for part in parts for leaf in leaves(part) if len(leaf) >= SHORT}
    sources = [
        {pointer for pointer, held in earlier if value in held and pointer}
        for value in carried
        if value not in task.ask
    ]
    document = own(one, record.documents, task.engine)
    true = [{document}] if document else []
    true += [users, *(found for found in sources if found)]
    cited = set(one.cites)
    stray = sum(1 for name in cited if name in record.documents and name != document)
    return Count(right=sum(1 for link in true if link & cited), golden=len(true), extra=stray)


def count(task: Task, record: Record) -> Count:
    """Right: true links cited, over every operation. Extra: a cited document not the call's own."""
    operations = [one for one in lined(record.events) if one.name in CITING]
    held = [(one.pointer, leaves(read(one.result))) for one in operations]
    counts = [linked(one, held[:spot], record, task) for spot, one in enumerate(operations)]
    return Count(
        right=sum(one.right for one in counts),
        golden=sum(one.golden for one in counts),
        extra=sum(one.extra for one in counts),
    )
