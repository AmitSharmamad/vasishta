# ruff: noqa: INP001 -- a script beside the training code, not a module of the server
"""A run's text cut into units, and for each stretch of tokens the earlier ones it attends to.

A unit is one thing in the window: the user's message, a line the server adds, a result, or a
reply of the model. A call inside a reply has two parts: its reason (the tool's name and the
reason, written first) and its body (the citations and the arguments, and with them its result).

Every token attends to everything in view before it, as the model's own attention does. The one
thing that changes what is in view is a fold: from then on the body and the result of each
folded call are out of view, and the call's reason stays. So a fold computes nothing again: what
is kept was read before the fold, and what is dropped is only left unread. An unfold puts them
back in view the same way. With no fold in a run, this is the model's own attention exactly.

The text is the exporter's: one turn per `<|im_start|>role ... <|im_end|>`, calls in
`<tool_call>` blocks, results in `<tool_response>` blocks in the order of their calls.
"""

import json
from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from itertools import accumulate, pairwise
from typing import Literal, TypedDict

START, END = "<|im_start|>", "<|im_end|>"
#: What the exporter wrote for a model that thinks; SmolLM2 has no think token, so it goes.
NO_THINK = "<think>\n\n</think>\n\n"
OPEN, CLOSE = "<tool_call>", "</tool_call>"
ANSWERED, DONE = "<tool_response>", "</tool_response>"
#: A pointer's hash: twelve hex characters, as `vasishta/pointers.py` defines it.
SHORT, HEX = 12, frozenset("0123456789abcdef")
FOLD, UNFOLD = "fold", "unfold"
#: The most tokens one stretch holds, so the scores of one stretch stay small.
CHUNK = 1_024

Kind = Literal["told", "asked", "line", "reply", "result"]
Range = tuple[int, int]
#: A stretch of tokens and the earlier token ranges it attends to; it attends to itself too.
Stretch = tuple[int, int, tuple[Range, ...]]


class Row(TypedDict):
    """One run as the exporter wrote it: its text and where the teacher's replies lie in it."""

    run_id: str
    split: str
    text: str
    spans: list[tuple[int, int]]


@dataclass(frozen=True)
class Call:
    """One call in a reply: where it starts, where its reason part ends, where its body ends."""

    start: int
    reason: int
    end: int
    name: str


@dataclass(frozen=True)
class Unit:
    kind: Kind
    start: int
    end: int
    #: A reply's calls, in order.
    calls: tuple[Call, ...] = ()
    #: A result's own call; none when the text holds no call for it.
    call: Call | None = None
    #: The hash on the unit's first line, as the record stamped it; empty when unstamped.
    pointer: str = ""


def thoughtless(text: str, kept: list[Range]) -> tuple[str, list[Range]]:
    """The text with every empty think block taken out, and the kept ranges moved to match."""
    pieces = text.split(NO_THINK)
    ends = list(accumulate(len(piece) + len(NO_THINK) for piece in pieces[:-1]))
    begins = [end - len(NO_THINK) for end in ends]
    moved = [
        (a - len(NO_THINK) * bisect_left(begins, a), b - len(NO_THINK) * bisect_right(ends, b))
        for a, b in kept
    ]
    return "".join(pieces), moved


def task(text: str, kept: list[Range]) -> tuple[str, list[Range]]:
    """The text without the instructions' turn, and the kept ranges moved to match."""
    if not text.startswith(f"{START}system"):
        return text, kept
    cut = text.index(END) + len(END) + 1
    return text[cut:], [(a - cut, b - cut) for a, b in kept]


def turns(text: str) -> list[tuple[str, int, int]]:
    """Every turn in order: its role, where it starts, and where it ends with its markers."""
    found = []
    at = text.find(START)
    while at >= 0:
        role = text[at + len(START) : text.index("\n", at)]
        close = text.index(END, at) + len(END)
        end = close + 1 if text.startswith("\n", close) else close
        found.append((role, at, end))
        at = text.find(START, end)
    return found


def stamped(line: str) -> str:
    """The hash off a stamp line, `[kind#hash]`; empty when the line is no stamp."""
    kind, sep, name = line.removeprefix("[").removesuffix("]").partition("#")
    bracketed = line.startswith("[") and line.endswith("]") and bool(sep) and bool(kind)
    return name if bracketed and len(name) == SHORT and set(name) <= HEX else ""


def first_line(text: str, start: int, end: int) -> str:
    """The line a unit's content opens with."""
    stop = text.find("\n", start, end)
    return text[start : end if stop < 0 else stop]


def reasoned(inside: str) -> tuple[str, int]:
    """A call block's tool, and how far its reason part runs inside the block; 0 with no reason."""
    try:
        call = json.loads(inside)
    except ValueError:
        return "", 0
    arguments = call.get("arguments") if isinstance(call, dict) else None
    reason = arguments.get("reason") if isinstance(arguments, dict) else None
    name = str(call.get("name", "")) if isinstance(call, dict) else ""
    if not isinstance(reason, str):
        return name, 0
    written = '"reason": ' + json.dumps(reason, ensure_ascii=False)
    place = inside.find(written)
    return name, place + len(written) if place >= 0 else 0


def calls(text: str, start: int, end: int) -> tuple[Call, ...]:
    """A reply's calls in order; a block never closed is not a call."""
    found = []
    at = text.find(OPEN, start, end)
    while at >= 0:
        shut = text.find(CLOSE, at, end)
        if shut < 0:
            break
        inside = at + len(OPEN)
        name, far = reasoned(text[inside:shut])
        found.append(Call(at, inside + far if far else at, shut + len(CLOSE), name))
        at = text.find(OPEN, shut, end)
    return tuple(found)


def answers(text: str, start: int, end: int) -> list[Range]:
    """Each result of a results turn; the turn's opening goes with the first, its close the last."""
    cuts = []
    at = text.find(ANSWERED, start, end)
    while at >= 0:
        cuts.append(at)
        at = text.find(ANSWERED, at + len(ANSWERED), end)
    edges = [start, *cuts[1:], end]
    return list(pairwise(edges))


def said(text: str, role: str, start: int, end: int) -> Unit:
    """A turn that is neither a reply nor results: the instructions, the user's, or a line."""
    if role == "system":
        return Unit("told", start, end)
    pointer = stamped(first_line(text, start + len(START) + len(role) + 1, end))
    return Unit("asked" if pointer else "line", start, end, pointer=pointer)


def units(text: str) -> list[Unit]:
    """The run as units in order, each result joined to the call that made it."""
    out: list[Unit] = []
    made: tuple[Call, ...] = ()
    for role, start, end in turns(text):
        if role == "assistant":
            made = calls(text, start, end)
            out.append(Unit("reply", start, end, calls=made))
        elif text.find(ANSWERED, start, end) >= 0:
            for place, (a, b) in enumerate(answers(text, start, end)):
                body = text.index(ANSWERED, a, b) + len(ANSWERED) + 1
                call = made[place] if place < len(made) else None
                pointer = stamped(first_line(text, body, b))
                out.append(Unit("result", a, b, call=call, pointer=pointer))
            made = ()
        else:
            out.append(said(text, role, start, end))
    return out


def body(text: str, unit: Unit) -> dict[str, object]:
    """What a fold or an unfold answered, read as JSON under its stamp; empty when it is not."""
    at = text.index(ANSWERED, unit.start, unit.end) + len(ANSWERED) + 1
    under = text.find("\n", at, unit.end) + 1 if unit.pointer else at
    try:
        read = json.loads(text[under : text.rindex(DONE, under, unit.end)])
    except ValueError:
        return {}
    return read if isinstance(read, dict) else {}


def folded(text: str, found: list[Unit], place: int) -> set[int]:
    """The results a fold's answer hides: every result from its first to its last, by pointer."""
    answer = body(text, found[place])
    where = {unit.pointer: index for index, unit in enumerate(found) if unit.pointer}
    first, last = where.get(str(answer.get("first"))), where.get(str(answer.get("last")))
    if first is None or last is None:
        return set()
    low, high = sorted((first, last))
    return {i for i in range(low, high + 1) if found[i].kind == "result"}


def merged(ranges: list[Range]) -> list[Range]:
    """The same ranges, neighbours joined and empty ones dropped."""
    out: list[Range] = []
    for a, b in ranges:
        if a >= b:
            continue
        if out and out[-1][1] == a:
            out[-1] = (out[-1][0], b)
        else:
            out.append((a, b))
    return out


def view(found: list[Unit], upto: int, gone: set[int]) -> list[Range]:
    """What is in view before a unit: every unit, less each folded call's body and its result."""
    answered = {u.call.start: i for i, u in enumerate(found) if u.call is not None}
    ranges: list[Range] = []
    for index, unit in enumerate(found[:upto]):
        if index in gone:
            continue
        at = unit.start
        for call in unit.calls:
            if answered.get(call.start) in gone:
                ranges.append((at, call.reason))
                at = call.end
        ranges.append((at, unit.end))
    return merged(ranges)


def sight(text: str, found: list[Unit]) -> list[list[Range]]:
    """For each unit, the earlier character ranges it attends to: all that is in view by then."""
    gone: set[int] = set()
    blocks: dict[str, set[int]] = {}
    out: list[list[Range]] = []
    for index, unit in enumerate(found):
        out.append(view(found, index, gone))
        call = unit.call
        if call is not None and call.name == FOLD and unit.pointer:
            blocks[unit.pointer] = folded(text, found, index)
            gone |= blocks[unit.pointer]
        elif call is not None and call.name == UNFOLD:
            block = str(body(text, unit).get("block", "")).partition("#")[2]
            gone -= blocks.pop(block, set())
    return out


def tokens(starts: list[int], a: int, b: int) -> Range:
    """A character range as the tokens that start inside it."""
    return bisect_left(starts, a), bisect_left(starts, b)


def stretches(found: list[Unit], seen: list[list[Range]], starts: list[int]) -> list[Stretch]:
    """The same in tokens, a token belonging where it starts; a long unit in several stretches."""
    out: list[Stretch] = []
    for unit, ranges in zip(found, seen, strict=True):
        first, last = tokens(starts, unit.start, unit.end)
        before = merged([tokens(starts, a, b) for a, b in ranges])
        for at in range(first, last, CHUNK):
            own = [(first, at)] if at > first else []
            out.append((at, min(at + CHUNK, last), tuple(merged([*before, *own]))))
    return out
