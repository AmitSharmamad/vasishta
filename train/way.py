# ruff: noqa: INP001 -- a script beside the training code, not a module of the server
"""The one way of working the scripted model follows, whatever the service or the task.

Each step is decided from what is in view and what is still missing, never from a script of
steps. In order, the first stage with something to do decides the step:

    a new turn       fold the turn before as one block, and recall, in one reply
    an earlier ask's results needed again, and folded     unfold that block
    an operation unknown from anything in view            search
    its contract not in view                              fetch
    the next golden step: a call on a service, code       the step
    over a file, a timer
    a way found by searching, with no memory of it yet    remember, as a procedure, once
    nothing missing                                       the answer

A reason names what decided the step. A call cites what it rests on: the user's message, the
unit that named its operation or its document, and each unit one of its values was read from.
A value is only ever taken from an ask, a contract or a unit in view; what is not in view is
fetched, and what must be worked out is worked out by code, never in the reply.
"""

import json
import string
from dataclasses import dataclass
from typing import NotRequired, TypedDict

from pydantic import JsonValue

#: Where a call on a service holds the values it is called with.
PARTS = ("path_params", "query_params", "body")
#: The tools a golden step may be: a call on a service, code or a script, the three of timers.
STEPS = ("rest", "python", "bash", "schedule", "scheduled", "unschedule")
#: How many searches a turn may take to list its operations before the trace is given up.
SEARCHES = 3
GIVEN_UP = "GIVEN UP"
#: What marks a procedure this way of working kept, so the maker can clear them between makings.
DOCUMENTS = "Documents: "
#: A status from here up says the service did not do what was asked.
FAILED = 400
#: The fewest characters a value has for its copy inside code to count as taken from a result.
COPIED = 4
#: The fewest units a turn leaves in view for a fold of them to be worth a block: a turn that
#: only looked in memory leaves one.
WORTH = 2

Call = dict[str, JsonValue]


class Gold(TypedDict):
    name: str
    call: Call
    #: The reason of a step that is not a call on a service; a service call's is worked out.
    reason: NotRequired[str]
    #: For code over a result kept as a file: which step's result, counted from 0.
    reads: NotRequired[int]
    #: What that code prints, said from the result's body, for when the result came whole and
    #: needs no code; with none, a result that came whole gives the task up.
    whole: NotRequired[str]
    #: Not planned from the start: its contract is fetched only once the steps before it are made.
    late: NotRequired[bool]


class Turn(TypedDict):
    ask: str
    #: The kind of ask in a few words, for the procedure a turn may leave in memory.
    about: str
    gold: list[Gold]
    answer: str
    #: Nothing installed does this: one search, then the answer says so.
    absent: NotRequired[bool]
    #: The user says no to what this turn asks them to approve.
    decline: NotRequired[bool]
    #: The turn whose results this one needs again, counted from 0.
    back: NotRequired[int]


class Task(TypedDict):
    key: str
    turns: list[Turn]
    #: `test` for a task held back from training, to check a model on; left out, it trains.
    split: NotRequired[str]
    #: Memory holds none of the procedures earlier tasks kept, so this one has to find its way.
    fresh: NotRequired[bool]


class Message(TypedDict, total=False):
    role: str
    content: str
    tool_calls: list[dict[str, JsonValue]]


@dataclass(frozen=True)
class Done:
    """One call the model made in this chat, the result that came back, and the turn it was in."""

    name: str
    arguments: Call
    pointer: str
    body: str
    turn: int


@dataclass(frozen=True)
class Now:
    """What a step is decided from: the task, the turn, every call made, and those still in view."""

    task: Task
    turn: int
    #: The pointer of each turn's user message, in order.
    users: list[str]
    record: list[Done]
    view: list[Done]

    @property
    def this(self) -> Turn:
        return self.task["turns"][self.turn]

    @property
    def ask(self) -> str:
        return self.this["ask"]

    @property
    def user(self) -> str:
        return self.users[self.turn]

    @property
    def calls(self) -> list[Call]:
        """The golden calls on services of this turn."""
        return [one["call"] for one in self.this["gold"] if one["name"] == "rest"]

    @property
    def played(self) -> list[Done | None]:
        """Each golden step reached so far with its result; none for a step that was not needed."""
        made = iter(self.stepped)
        out: list[Done | None] = []
        for one in self.this["gold"]:
            source = out[one["reads"]] if "reads" in one else None
            if "whole" in one and source is not None and not kept_at(source):
                out.append(None)
                continue
            result = next(made, None)
            if result is None:
                break
            out.append(result)
        return out

    @property
    def planned(self) -> list[Call]:
        """The service calls to get ready for: all up to a step not planned from the start."""
        reached = len(self.played)
        steps = self.this["gold"]
        late = [place for place, one in enumerate(steps) if one.get("late") and place > reached]
        ahead = steps[: late[0]] if late else steps
        return [one["call"] for one in ahead if one["name"] == "rest"]

    @property
    def mine(self) -> list[Done]:
        """The calls of this turn."""
        return [one for one in self.record if one.turn == self.turn]

    @property
    def stepped(self) -> list[Done]:
        """The golden steps of this turn made so far, in order."""
        return [one for one in self.mine if one.name in STEPS]


def key_of(call: Call) -> str:
    return f"{call['method']} {call['endpoint']}"


def wanted(calls: list[Call]) -> list[tuple[str, str]]:
    """The operations a turn calls, each once, in the order first called."""
    pairs = [(str(one["service"]), key_of(one)) for one in calls]
    return list(dict.fromkeys(pairs))


def leaves(value: JsonValue) -> list[str]:
    """Every string and number inside a value, as text."""
    if isinstance(value, dict):
        return [leaf for inner in value.values() for leaf in leaves(inner)]
    if isinstance(value, list):
        return [leaf for inner in value for leaf in leaves(inner)]
    return [] if value is None or isinstance(value, bool) else [str(value)]


def values(call: Call) -> list[tuple[str, str]]:
    """A service call's values, each with the name it goes under."""
    out = []
    for part in PARTS:
        given = call.get(part)
        for name, value in given.items() if isinstance(given, dict) else []:
            out += [(name, leaf) for leaf in leaves(value)]
    return out


def answered(one: Done) -> JsonValue:
    """A result as JSON; a result that is not JSON is its text."""
    try:
        return json.loads(one.body)
    except ValueError:
        return one.body


def document(one: Done, service: str, key: str) -> str:
    """The pointer one search or fetch gave an operation's document; empty when it showed none."""
    rows = answered(one)
    if one.name == "search" and isinstance(rows, dict):
        hits = rows["hits"]
        found = [row["id"] for row in hits if (row["service"], row["key"]) == (service, key)]
    elif one.name == "fetch" and one.arguments["service"] == service and isinstance(rows, list):
        named = [(f"{row['api']['method']} {row['api']['path']}", row["document"]) for row in rows]
        found = [pointer for name, pointer in named if name == key]
    else:
        found = []
    return str(found[0]) if found else ""


def remembered(one: Done, service: str, key: str) -> str:
    """The pointer of a procedure a recall returned that names this operation; empty for none."""
    rows = answered(one) if one.name == "recall" else []
    kept = [row for row in rows if row["kind"] == "procedure"] if isinstance(rows, list) else []
    named = [row["id"] for row in kept if f"{service} {key}" in row["body"]]
    return str(named[0]) if named else ""


def named(one: Done, service: str, key: str) -> tuple[str, str]:
    """How one unit names an operation, and the pointer to cite for it; empty when it does not."""
    if one.name in ("search", "fetch") and document(one, service, key):
        return one.name, one.pointer
    memory = remembered(one, service, key)
    if memory or (one.name == "fold" and f"{service} {key}" in one.body):
        return ("memory", memory) if memory else ("fold", one.pointer)
    return "", ""


def source(now: Now, service: str, key: str) -> tuple[str, str]:
    """Where an operation is known from in view, and that unit's pointer: the nearest wins."""
    found = (named(one, service, key) for one in reversed(now.view))
    return next((pair for pair in found if pair[0]), ("", ""))


def read(now: Now, service: str, key: str) -> str:
    """The pointer of an operation's document, from a fetch of its contract still in view."""
    fetches = [one for one in reversed(now.view) if one.name == "fetch"]
    pointers = [document(one, service, key) for one in fetches]
    return next((pointer for pointer in pointers if pointer), "")


def held(now: Now) -> list[Done]:
    """The units in view a value may be read from: results of steps, and blocks of folds."""
    return [one for one in reversed(now.view) if one.name in (*STEPS, "fold")]


def given(now: Now) -> str:
    """What a value needs no unit cited for: the ask's words and the contracts in view."""
    return now.ask + "".join(one.body for one in now.view if one.name == "fetch")


def origin(now: Now, value: str) -> str:
    """The pointer of what a value is read from, beyond this ask: an earlier ask, else a unit."""
    asked = [(now.users[turn], now.task["turns"][turn]["ask"]) for turn in range(now.turn)]
    said_in = [pointer for pointer, words in reversed(asked) if value in words]
    units = [one.pointer for one in held(now) if value in one.body]
    return next(iter([*said_in, *units]), "")


def kept_at(one: Done) -> str:
    """The path of the file a result was kept as; empty when it came whole."""
    result = answered(one)
    file = result.get("file") if isinstance(result, dict) else None
    return str(file["path"]) if isinstance(file, dict) else ""


def copied(one: Done, text: list[str]) -> bool:
    """Whether a value of a result's body was copied into a longer text of a call, such as code."""
    result = answered(one)
    body = result.get("body") if isinstance(result, dict) else None
    taken = [leaf for leaf in leaves(body) if len(leaf) >= COPIED]
    return any(leaf in value and leaf != value for leaf in taken for value in text)


def rests(now: Now, call: Call, document_of: str) -> list[str]:
    """What a step cites: the ask, its document if any, each unit a value or a file is from."""
    cited = [now.user, *([document_of] if document_of else [])]
    text = leaves(call)
    kept_as = [(one.pointer, kept_at(one)) for one in held(now) if kept_at(one)]
    files = [pointer for pointer, path in kept_as if any(path in value for value in text)]
    files += [one.pointer for one in held(now) if copied(one, text)]
    pointers = ["" if value in given(now) else origin(now, value) for value in text]
    for pointer in [*files, *pointers]:
        if pointer and pointer not in cited:
            cited.append(pointer)
    return cited


def unseen(now: Now, call: Call) -> list[str]:
    """The names of a service call's values that nothing in view holds: no ask, contract or unit."""
    return sorted(
        {n for n, value in values(call) if value not in given(now) and not origin(now, value)}
    )


def call(name: str, reason: str, arguments: Call) -> dict[str, JsonValue]:
    """One call, its reason written first."""
    return {"function": {"name": name, "arguments": {"reason": reason, **arguments}}}


def reply(*calls: dict[str, JsonValue]) -> Message:
    return {"role": "assistant", "content": "", "tool_calls": list(calls)}


def said(words: str) -> Message:
    return {"role": "assistant", "content": words}


def kept(now: Now) -> str:
    """A fold's reason: what the turn before held that a later step may rest on."""
    before = now.task["turns"][now.turn - 1]
    done = [one for one in now.record if one.turn == now.turn - 1]
    calls = [one.arguments for one in done if one.name == "rest"]
    parts = []
    for service, key in wanted(calls):
        pointers = [document(one, service, key) for one in done if one.name == "fetch"]
        parts.append(f"{service} {key} is {next(filter(None, pointers), 'unread')}")
    pairs = [pair for one in calls for pair in values(one)]
    parts += dict.fromkeys(f"{name} {value}" for name, value in pairs if value not in before["ask"])
    timers = [answered(one) for one in done if one.name == "schedule"]
    parts += [f"timer {row['label']} is {row['id']}" for row in timers if "id" in row]
    if not parts:
        return "The last ask is answered, and nothing of it is needed in view."
    return f"The last ask is answered. Kept from it: {'; '.join(parts)}."


def opened(now: Now) -> Message | None:
    """A turn's first reply: the turn before folded as one block, and memory asked."""
    if now.mine:
        return None
    before = [one for one in now.view if one.turn == now.turn - 1 and one.name != "fold"]
    first = "A new ask: look in memory for a way to do this first."
    recall = call("recall", first, {"query": now.ask})
    if len(before) < WORTH:
        return reply(recall)
    stretch: Call = {"first": before[0].pointer, "last": before[-1].pointer}
    return reply(call("fold", kept(now), stretch), recall)


def returned(now: Now) -> Message | None:
    """An earlier result brought back: read by pointer when a block names it, else unfolded."""
    back = now.this.get("back")
    if back is None or any(one.name in ("read", "unfold") for one in now.mine):
        return None
    wanted_back = [one for one in now.record if one.turn == back and one.name in STEPS][-1]
    blocks = [one for one in now.view if one.name == "fold"]
    naming = [one for one in blocks if wanted_back.pointer.partition("#")[2] in one.body]
    if naming:
        reason = "What is asked for is in one folded result, which a block names: read that result."
        return reply(call("read", reason, {"pointer": wanted_back.pointer}))
    block = next(one.pointer for one in now.record if one.name == "fold" and one.turn == back + 1)
    reason = "What is asked for is in the results of an earlier ask, now folded: bring them back."
    return reply(call("unfold", reason, {"block": block}))


def searched(now: Now) -> Message | None:
    """A search while an operation is known from nothing in view; the second names the service."""
    missing = [pair for pair in wanted(now.planned) if not source(now, *pair)[0]]
    count = sum(one.name == "search" for one in now.mine)
    if not missing and (count or not now.this.get("absent")):
        return None
    if count >= SEARCHES:
        return said(f"{GIVEN_UP}: no search lists {missing}")
    services = sorted({service for service, _ in missing})
    first = "No operation for this is in view yet, so search the services for it."
    again = f"The search did not list what is needed; list what {', '.join(services)} can do."
    scope: Call = {"services": services} if count else {}
    asked: Call = {"citations": [now.user], "query": now.ask, **scope}
    return reply(call("search", again if count else first, asked))


#: Why a contract is fetched, by where its operation is known from.
WHY = {
    "search": "The search lists {keys}; the contract is not in view yet, so read it.",
    "memory": "Memory names {keys} for this kind of ask; a call needs the contract, so read it.",
    "fold": "{keys} was used before and its contract is folded away; read it again first.",
}


def fetched(now: Now) -> Message | None:
    """A fetch of the contracts not in view, one service at a time."""
    unread = [pair for pair in wanted(now.planned) if not read(now, *pair)]
    if not unread:
        return None
    service = unread[0][0]
    keys = [key for name, key in unread if name == service]
    sources = [source(now, service, key) for key in keys]
    cited = [now.user, *dict.fromkeys(pointer for _, pointer in sources)]
    reason = WHY[sources[0][0]].format(keys=", ".join(keys))
    return reply(call("fetch", reason, {"citations": cited, "service": service, "keys": keys}))


def at(result: JsonValue, path: str) -> str:
    """One value of a result, by its keys and places joined with dots."""
    for part in path.split("."):
        if isinstance(result, list):
            result = result[int(part)]
        elif isinstance(result, dict):
            result = result[part]
    return str(result)


def filled(now: Now, text: str) -> str:
    """A text with each place filled: @N:path@ from the N-th step's result, @timer:label@ its id."""
    timers = [answered(one) for one in now.record if one.name == "schedule"]
    for row in [row for row in timers if isinstance(row, dict) and "id" in row]:
        text = text.replace(f"@timer:{row['label']}@", str(row["id"]))
    for place, one in enumerate(now.played):
        mark = f"@{place}:"
        while mark in text and one is not None:
            start = text.index(mark)
            end = text.index("@", start + len(mark))
            value = at(answered(one), text[start + len(mark) : end])
            text = text[:start] + value + text[end + 1 :]
    return text


def placed(now: Now, value: JsonValue) -> JsonValue:
    """A golden step's value, every text in it filled from the results of the steps before."""
    if isinstance(value, dict):
        return {name: placed(now, inner) for name, inner in value.items()}
    if isinstance(value, list):
        return [placed(now, inner) for inner in value]
    return filled(now, value) if isinstance(value, str) else value


def why(now: Now, made: int) -> str:
    """A service call's reason: what the last call said, what a later one lacks, or nothing."""
    last = now.stepped[-1] if now.stepped and now.stepped[-1].name == "rest" else None
    result = answered(last) if last is not None else None
    status = result.get("status") if isinstance(result, dict) else None
    later = [one["call"] for one in now.this["gold"][made + 1 :] if one["name"] == "rest"]
    absent = unseen(now, later[0]) if later else []
    if isinstance(status, int) and status >= FAILED:
        return f"The last call answered {status}: look at what the service does have."
    if absent:
        return f"{', '.join(absent)} for a later call is not in view: look it up first."
    return "Every value is in view now: read what the user asked for."


def ready(now: Now, step: Gold) -> Call | None:
    """A golden step's call with its places filled; none when a result does not hold one."""
    source = now.played[step["reads"]] if "reads" in step else None
    if source is not None and not kept_at(source):
        return None
    try:
        made = placed(now, step["call"])
    except (KeyError, IndexError, ValueError):
        return None
    return made if isinstance(made, dict) else None


def acted(now: Now) -> Message | None:
    """The next golden step, with what it rests on; a service call's reason is worked out."""
    made = len(now.played)
    if made == len(now.this["gold"]):
        return None
    step = now.this["gold"][made]
    arguments = ready(now, step)
    if arguments is None:
        return said(f"{GIVEN_UP}: a result does not hold what this step takes from it")
    on_service = step["name"] == "rest"
    document_of = read(now, str(arguments["service"]), key_of(arguments)) if on_service else ""
    reason = why(now, made) if on_service else step["reason"]
    cited = rests(now, arguments, document_of)
    return reply(call(step["name"], reason, {"citations": cited, **arguments}))


def procedure(now: Now) -> str:
    """A way that worked, for the kind of ask: when it applies, the steps, what to avoid."""
    operations = wanted(now.calls)
    pairs = [pair for one in now.calls for pair in values(one)]
    looked = sorted({name for name, value in pairs if value not in given(now)})
    avoid = f" Never guess {', '.join(looked)}: read it from what came before." if looked else ""
    way = " then ".join(f"{service} {key}" for service, key in operations)
    read_at = [f"{service} {key} is {read(now, service, key)}" for service, key in operations]
    steps = f"read the contract of {way}, and call in that order."
    return f"For {now.this['about']}: {steps}{avoid} {DOCUMENTS}{'; '.join(read_at)}."


def learned(now: Now) -> Message | None:
    """A procedure kept once, at the end of a turn that had to search for its way."""
    searched_here = any(one.name == "search" for one in now.mine)
    if not searched_here or not now.calls or any(one.name == "remember" for one in now.mine):
        return None
    reason = "This way was found by searching and memory did not hold it: keep it."
    return reply(call("remember", reason, {"kind": "procedure", "body": procedure(now)}))


#: The way of working, in order: the first stage with something to do decides the step.
STAGES = (opened, returned, searched, fetched, acted, learned)


def printed(turn: Turn, played: list[Done | None]) -> str:
    """What the last code step printed; for one not needed, the same said from the result's body."""
    out = ""
    for step, one in zip(turn["gold"], played, strict=False):
        result = answered(one) if one is not None else None
        if isinstance(result, dict) and "stdout" in result:
            out = str(result["stdout"]).strip()
        elif one is None:
            whole = played[step["reads"]]
            source = answered(whole) if whole is not None else None
            body = source.get("body") if isinstance(source, dict) else None
            out = string.Formatter().vformat(step["whole"], (), {"body": body})
    return out


def places(now: Now) -> dict[str, JsonValue]:
    """What an answer's sentence is filled from: the last call's body, code's output, a result."""
    turns = (now.turn, now.this.get("back", now.turn))
    steps = [one for one in now.record if one.turn in turns and one.name in STEPS]
    results = [(one.name, answered(one)) for one in steps]
    bodies = [result for name, result in results if name == "rest" and isinstance(result, dict)]
    body = bodies[-1].get("body") if bodies else None
    out = printed(now.this, now.played)
    return {"body": body, "out": out, "last": results[-1][1] if results else None}


def step(now: Now) -> Message:
    """The next move: what is still missing decides it; with nothing missing, the answer."""
    moves = (stage(now) for stage in STAGES)
    move = next((one for one in moves if one is not None), None)
    if move is not None:
        return move
    try:
        return said(string.Formatter().vformat(now.this["answer"], (), places(now)))
    except (KeyError, IndexError, TypeError):
        return said(f"{GIVEN_UP}: the results do not hold what the answer says")
