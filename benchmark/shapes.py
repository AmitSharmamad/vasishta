# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""What every grader reads and answers: a task line, a kept run, and a count.

A grader is one file with a NAME and one function, count(task, record). It reads this file and
no other grader.
"""

from collections.abc import Callable, Iterable, Sequence
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, JsonValue
from vasishta.agent.providers.langchain.pointers import unstamp
from vasishta.pointers import named

TASKS = Path(__file__).parent / "tasks.jsonl"
#: The agent's lookups. A call that is neither a lookup nor one of its own is an operation.
LOOKUPS = frozenset({"search", "fetch"})
#: The agent's own tools: memory and the window. No grader counts them.
OWN = frozenset({"remember", "recall", "revise", "forget", "fold", "unfold", "read", "new"})
#: What rides on every call beside its own fields.
RIDES = ("reason", "citations")
#: The concern whose final list is the golden docs themselves, each by its document id.
DOCS = "search"


class Doc(BaseModel):
    """One document by the two names that never change: its service and its key."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    service: str
    key: str


class Step(BaseModel):
    """One call by its tool and its fields; a golden one holds only what the ask fixes."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    tool: str
    call: dict[str, JsonValue]


class Task(BaseModel):
    """One line of the task file: the ask, and the golden docs, steps and final list."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    id: str
    level: int
    concern: Literal["search", "execution", "install"]
    ask: str
    #: What a search must show, in the golden order.
    docs: list[Doc]
    #: The golden calls in order, each going to the grader of its tool.
    steps: list[Step] = []
    #: The final list, for a task that asks for one and is not a list of docs.
    answer: list[str] = []
    #: Whether the final list's order is the golden one's, because the ask fixes it.
    ordered: bool = False
    #: The service the web tool calls through, installed and pinned before the run.
    engine: str | None = None
    #: The golden package of a task that installs a service; the install grader reads it.
    package: dict[str, JsonValue] | None = None
    #: Where the vendor publishes the file that golden package is made from; `golden.py` reads it.
    address: str | None = None
    #: The golden packages of a task that installs several services, one a service.
    packages: list[dict[str, JsonValue]] = []
    #: What the agent is handed before the ask: a file or a folder, as a path from this folder.
    #: The run writes the path the server gave it in place of `{given}` in the ask.
    given: str | None = None


class Event(BaseModel):
    """One event of a chat as the server sends it; only what a grader reads."""

    model_config = ConfigDict(extra="ignore")

    kind: str
    id: str = ""
    name: str = ""
    call: dict[str, JsonValue] = {}
    result: str = ""
    content: str = ""


class Record(BaseModel):
    """One run as kept: the chat, the calls the server held for a yes, each document id's name."""

    model_config = ConfigDict(extra="ignore")

    task: str
    events: list[Event]
    #: The server holds a call for the user's yes when it changes something: its own mark.
    held: list[Step] = []
    documents: dict[str, Doc]
    #: Each file a held call names, by its path, as base64.
    files: dict[str, str] = {}


class Made(BaseModel):
    """One call the agent made: its own fields, what it cites, and what came back."""

    model_config = ConfigDict(frozen=True)

    name: str
    call: dict[str, JsonValue]
    cites: list[str]
    #: The result's pointer, whole; empty when the result carries none.
    pointer: str
    result: str


class Count(BaseModel):
    """What one grader counted; its score is right / (golden + extra)."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    right: int
    golden: int
    extra: int = 0


def lined(events: list[Event]) -> list[Made]:
    """Each tool call in the order made, with what it cites and the result that came back."""
    results = {one.id: unstamp(one.result) for one in events if one.kind == "tool_result"}
    made = []
    for one in events:
        if one.kind != "tool_call":
            continue
        name, text = results.get(one.id, (None, ""))
        cites = one.call.get("citations")
        own = {field: value for field, value in one.call.items() if field not in RIDES}
        cited = [str(pointer) for pointer in cites] if isinstance(cites, list) else []
        pointer = named("result", name) if name else ""
        made.append(Made(name=one.name, call=own, cites=cited, pointer=pointer, result=text))
    return made


def holds(gold: JsonValue, made: JsonValue) -> bool:
    """Whether a made value holds a golden one: every field and every item the golden one names."""
    if isinstance(gold, dict) and isinstance(made, dict):
        return all(name in made and holds(one, made[name]) for name, one in gold.items())
    if isinstance(gold, list) and isinstance(made, list):
        return all(any(holds(one, other) for other in made) for one in gold)
    return type(gold) is type(made) and gold == made


def longest[Gold, Other](
    golden: Sequence[Gold], made: Sequence[Other], fits: Callable[[Gold, Other], bool]
) -> int:
    """The most golden items that are among the made ones in the golden order."""
    best = [0] * (len(made) + 1)
    for gold in golden:
        row = [0]
        for spot, one in enumerate(made):
            taken = best[spot] + (1 if fits(gold, one) else 0)
            row.append(max(best[spot + 1], row[spot], taken))
        best = row
    return best[-1]


def total(counts: Iterable[Count]) -> Count:
    """Counts added: the one way a grader's parts, a row, a column or the table is summed."""
    held = list(counts)
    return Count(
        right=sum(one.right for one in held),
        golden=sum(one.golden for one in held),
        extra=sum(one.extra for one in held),
    )
