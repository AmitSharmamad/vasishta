# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""The agent's tool calls against a task's golden calls, both as the chat holds a tool call.

The calls are split in two: the lookups, search and fetch, and the operations, every other call.
The lookups are graded on the golden operations they found; the operations on the golden order
and on the golden arguments.
"""

from collections.abc import Callable, Mapping, Sequence

from pydantic import BaseModel, ConfigDict, JsonValue

SEARCH = "search"
FETCH = "fetch"
#: The agent's own lookups; every other tool call is an operation.
LOOKUPS = frozenset({SEARCH, FETCH})
#: The fields of a call on a service that name its operation, as a lookup lists it.
OPERATION = ("service", "method", "endpoint")


class Call(BaseModel):
    """One tool call as the chat holds it: the tool's name, what it was called with, the answer."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    name: str
    call: dict[str, JsonValue]
    result: str = ""


class Hit(BaseModel):
    model_config = ConfigDict(extra="ignore")

    service: str
    key: str


class Hits(BaseModel):
    """What a search answered; only its hits are read. A refused search shows none."""

    model_config = ConfigDict(extra="ignore")

    hits: list[Hit] = []


class Called(BaseModel):
    """A run against its golden calls: operations found, the order kept, the arguments right."""

    model_config = ConfigDict(frozen=True)

    #: Golden operations a search listed or a fetch read, of those that name one.
    found: int
    findable: int
    #: Golden calls made in the golden order, their arguments aside; then with their arguments.
    order: int
    arguments: int
    golden: int


def filled(value: JsonValue, ids: Mapping[str, str]) -> JsonValue:
    """A golden value with each of our keys replaced by the id its service gave it."""
    if isinstance(value, dict):
        return {name: filled(one, ids) for name, one in value.items()}
    if isinstance(value, list):
        return [filled(one, ids) for one in value]
    return ids.get(value, value) if isinstance(value, str) else value


def held(gold: JsonValue, made: JsonValue) -> bool:
    """Whether a made value holds a golden one: every field and every item the golden one names."""
    if isinstance(gold, dict) and isinstance(made, dict):
        return all(name in made and held(one, made[name]) for name, one in gold.items())
    if isinstance(gold, list) and isinstance(made, list):
        return all(any(held(one, other) for other in made) for one in gold)
    return type(gold) is type(made) and gold == made


def named(gold: Call, made: Call) -> bool:
    """Whether a made call is the golden one, arguments aside: the tool, and each plain field."""
    plain: JsonValue = {
        name: one for name, one in gold.call.items() if not isinstance(one, dict | list)
    }
    return gold.name == made.name and held(plain, made.call)


def whole(gold: Call, made: Call) -> bool:
    """Whether a made call is the golden one with its arguments: the tool, and every field."""
    return gold.name == made.name and held(gold.call, made.call)


def longest(
    golden: Sequence[Call], made: Sequence[Call], fits: Callable[[Call, Call], bool]
) -> int:
    """The most golden calls that are among the made ones in the golden order."""
    best = [0] * (len(made) + 1)
    for gold in golden:
        row = [0]
        for spot, one in enumerate(made):
            taken = best[spot] + (1 if fits(gold, one) else 0)
            row.append(max(best[spot + 1], row[spot], taken))
        best = row
    return best[-1]


def operation(call: Call) -> str:
    """A call's operation as a lookup names it: service, method, endpoint; none for another tool."""
    service, method, endpoint = (call.call.get(name) for name in OPERATION)
    there = isinstance(service, str) and isinstance(method, str) and isinstance(endpoint, str)
    return f"{service} {method} {endpoint}" if there else ""


def seen(lookups: Sequence[Call]) -> set[str]:
    """Every operation the lookups put before the agent: what a search listed, what a fetch read."""
    answered = [one.result for one in lookups if one.name == SEARCH and one.result]
    listed = [Hits.model_validate_json(result) for result in answered]
    shown = {f"{hit.service} {hit.key}" for page in listed for hit in page.hits}
    for one in lookups:
        keys = one.call.get("keys")
        if one.name == FETCH and isinstance(keys, list):
            shown |= {f"{one.call.get('service')} {key}" for key in keys}
    return shown


def called(golden: Sequence[Call], made: Sequence[Call], ids: Mapping[str, str]) -> Called:
    """The made calls split into lookups and operations, each graded against the golden calls."""
    gold = [
        Call(name=one.name, call={name: filled(value, ids) for name, value in one.call.items()})
        for one in golden
    ]
    lookups = [one for one in made if one.name in LOOKUPS]
    operations = [one for one in made if one.name not in LOOKUPS]
    wanted = {operation(one) for one in golden} - {""}
    return Called(
        found=len(wanted & seen(lookups)),
        findable=len(wanted),
        order=longest(gold, operations, named),
        arguments=longest(gold, operations, whole),
        golden=len(gold),
    )
