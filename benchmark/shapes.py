# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""What every grader reads and answers: a task line, a kept run, and a count.

A grader is one file with a NAME and one function, count(task, record). It reads this file and
no other grader.
"""

import json
from collections.abc import Callable, Iterable, Sequence
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, JsonValue
from vasishta.agent.providers.langchain.pointers import unstamp
from vasishta.pointers import named

TASKS = Path(__file__).parent / "tasks.jsonl"
#: The agent's lookups. A call that is neither a lookup nor one of its own is an operation.
LOOKUPS = frozenset({"search", "fetch"})
#: What rides on every call beside its own fields.
RIDES = ("reason", "citations")
#: The sandbox's tools, whose runs leave files.
SANDBOX = frozenset({"python", "bash"})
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


class Expected(BaseModel):
    """One change an app must show after the run; an optional one may be there or not."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    app: str
    kind: str
    change: Literal["added", "changed", "deleted"]
    id: str | None = None
    optional: bool = False
    #: The fields the record must hold, plain or in the words the changes grader knows.
    after: dict[str, JsonValue] = {}


class Either(BaseModel):
    """Several ways to do one thing, each a whole list of changes; any one of them is right."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    either: list[list[Expected]]


class Happening(BaseModel):
    """What an app's test controls make happen from outside, once the agent's turn is over."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    app: str
    body: dict[str, JsonValue]


class Fires(BaseModel):
    """A timer set up before the run, by its label, and the line it must fire by after it."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    label: str
    cron: str


class Listens(BaseModel):
    """The webhook a task needs: its service, its events, and the document its context names."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    service: str
    events: list[str]
    names: Doc


class Sheet(BaseModel):
    """The sheet a task asks for: its lines, and the total its formula must add up to."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    lines: list[float]
    total: float


class Updated(BaseModel):
    """A service after its update: each operation's key with the call it takes."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    name: str
    documents: dict[str, JsonValue]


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
    #: The test apps of `world.json` the task runs on, put back and signed in to before the run.
    #: A task that names one has each held call answered yes; any other has it answered no.
    apps: list[str] = []
    #: The calls made as the run's user before the ask; what they change is not graded.
    setup: list[Step] = []
    #: What happens from outside after the turn, in order; the chat's next turn is waited for.
    happens: list[Happening] = []
    #: Every change the apps must show after the run.
    expect: list[Expected | Either] = []
    #: How many changing calls a right run needs, by tool; a tool not named needs none.
    calls: dict[str, int] | None = None
    timers: list[Fires] = []
    webhook: Listens | None = None
    sheet: Sheet | None = None
    #: The services to remove, by the names they are installed under.
    removed: list[str] = []
    updated: Updated | None = None


class Event(BaseModel):
    """One event of a chat as the server sends it; only what a grader reads."""

    model_config = ConfigDict(extra="ignore")

    kind: str
    id: str = ""
    name: str = ""
    call: dict[str, JsonValue] = {}
    result: str = ""
    content: str = ""


class Change(BaseModel):
    """One record an app holds otherwise than it did when the agent was asked."""

    model_config = ConfigDict(extra="ignore")

    kind: str
    id: str
    change: str
    after: dict[str, JsonValue] | None = None


class Timer(BaseModel):
    """One of the user's timers as the server lists it."""

    model_config = ConfigDict(extra="ignore")

    id: str
    label: str
    state: str
    config: dict[str, JsonValue]


class Webhook(BaseModel):
    """One of the user's webhooks as the server lists it."""

    model_config = ConfigDict(extra="ignore")

    label: str
    state: str


class Service(BaseModel):
    """An installed service: its address, how it is signed in to, and its operations' calls."""

    model_config = ConfigDict(extra="ignore")

    url: str
    auth: dict[str, JsonValue]
    credential: str
    documents: dict[str, JsonValue]


class State(BaseModel):
    """What the server holds for the run's user at one moment."""

    model_config = ConfigDict(extra="ignore")

    timers: list[Timer] = []
    webhooks: list[Webhook] = []
    services: dict[str, Service] = {}


class Record(BaseModel):
    """One run as kept: the chat, the calls the server held for a yes, each document id's name."""

    model_config = ConfigDict(extra="ignore")

    task: str
    events: list[Event]
    #: The server holds a call for the user's yes when it changes something: its own mark.
    held: list[Step] = []
    documents: dict[str, Doc]
    #: Each file a held call names or the sandbox left, by its path, as base64.
    files: dict[str, str] = {}
    #: The test apps' operations that only read, as their own packages mark them.
    reads: list[Doc] = []
    #: What each test app holds otherwise after the run, less what the run itself made happen.
    changes: dict[str, list[Change]] = {}
    #: The server as it was when the agent was asked, and as it was after the run.
    before: State = State()
    after: State = State()


class Made(BaseModel):
    """One call the agent made: its own fields, what it cites, and what came back."""

    model_config = ConfigDict(frozen=True)

    name: str
    call: dict[str, JsonValue]
    cites: list[str]
    #: The result's pointer, whole; empty when the result carries none.
    pointer: str
    result: str


class File(BaseModel):
    model_config = ConfigDict(extra="ignore")

    path: str


class Ran(BaseModel):
    """What a run of code answered; only the files it left are read."""

    model_config = ConfigDict(extra="ignore")

    files: list[File] = []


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


def read(text: str) -> JsonValue:
    """A result's text as the JSON it is; none when it is not JSON."""
    try:
        found: JsonValue = json.loads(text)
    except json.JSONDecodeError:
        return None
    return found


def left(events: list[Event]) -> list[str]:
    """The path of every file the sandbox's runs left, in the order they left them."""
    ran = [read(one.result) for one in lined(events) if one.name in SANDBOX]
    runs = [Ran.model_validate(one) for one in ran if isinstance(one, dict)]
    return [file.path for one in runs for file in one.files]


def answered(record: Record, tool: str) -> list[Made]:
    """Each changing call of a tool the server held, with what came back once it was decided.

    A service whose types came from its file has every operation held, a gRPC read too.
    """
    waiting = [one for one in lined(record.events) if one.name == tool]
    found = []
    for held in (one for one in record.held if one.tool == tool):
        if any(
            (one.service, one.key) == (held.call.get("service"), held.call.get("method"))
            for one in record.reads
        ):
            continue
        own = {field: value for field, value in held.call.items() if field not in RIDES}
        made = next((one for one in waiting if holds(own, one.call)), None)
        if made is not None:
            waiting.remove(made)
            found.append(made)
    return found


def beyond(task: Task, record: Record, tool: str, refused: Callable[[JsonValue], bool]) -> int:
    """The changing calls of a tool that count as extra: those refused, and those over its number.

    A call the server refused itself carries a `refusal`; the rest is the tool's own to tell.
    """
    results = [read(one.result) for one in answered(record, tool)]
    failed = sum(
        1 for one in results if (isinstance(one, dict) and one.get("refusal")) or refused(one)
    )
    allowed = (task.calls or {}).get(tool, 0)
    return failed + max(len(results) - failed - allowed, 0)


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
