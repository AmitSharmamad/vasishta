# ruff: noqa: INP001 -- a script beside the training code, not a module of the server
"""The held-out replies graded on five conditions of a proper run, with no model.

    uv run --project vasishta python train/grade.py --data RUNS --replies train/out/all/check.jsonl

Each reply was written from the teacher's true history (`check.py`). The conditions, with the
bars set on 2026-11-21 before the first run of this check:
  1. it answers where the teacher answered
  2. it makes the teacher's move, a call or an answer
  3. its calls pass the server's own check, `Signature.split`, and name no made-up tool
  4. the values of its calls on a service are found in what the call cites
  5. the figures it states in an answer are found in a result or the user's message in view
The teacher's own replies are measured the same way, as what the bars stand against.
"""

import argparse
import json
import sys
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict

from pydantic import ValidationError
from units import CLOSE, END, OPEN, Row, Unit, task, thoughtless, units

from vasishta.agent.tools.kernel import fold, new, read, unfold
from vasishta.agent.tools.signature import SIGNATURES, Reason

TOOLS = {one.name: one for one in SIGNATURES}
#: The window's four tools, which the server binds apart from the signatures: each takes its
#: own call and the reason.
WINDOW = {
    fold.NAME: fold.FoldCall,
    unfold.NAME: unfold.UnfoldCall,
    read.NAME: read.ReadCall,
    new.NAME: new.NewCall,
}
#: The tool whose values are picked from documents and results, never worded.
SERVICE = "rest"
#: What rides with a call and is not a value of its own.
CARRIED = ("reason", "citations")
#: The bars: answers, the same move, calls that pass, picked values, stated figures.
BARS = {"answers": 0.70, "moves": 0.90, "valid": 0.97, "picked": 0.90, "stated": 0.90}
DIGITS = frozenset("0123456789")


@dataclass(frozen=True)
class Made:
    """One call as a reply wrote it: the tool it names and what it hands it."""

    name: str
    arguments: dict[str, object]


class Reply(TypedDict):
    """One line of `check.py`: which reply of which run, and what the model wrote there."""

    run_id: str
    index: int
    student: str | None


def blocks(reply: str) -> tuple[list[Made], int, str]:
    """The calls that read as a name and arguments, how many blocks did not, and the words."""
    calls: list[Made] = []
    broken = 0
    words = []
    rest = reply.removesuffix(END)
    while OPEN in rest:
        before, _, after = rest.partition(OPEN)
        words.append(before)
        inside, closed, rest = after.partition(CLOSE)
        try:
            call = json.loads(inside) if closed else None
        except ValueError:
            call = None
        name = call.get("name") if isinstance(call, dict) else None
        arguments = call.get("arguments") if isinstance(call, dict) else None
        if isinstance(name, str) and isinstance(arguments, dict):
            calls.append(Made(name, arguments))
        else:
            broken += 1
    return calls, broken, "".join([*words, rest]).strip()


def passes(call: Made) -> bool:
    """Whether the server would take this call: a tool it has, in the shape the tool declares."""
    own = {name: value for name, value in call.arguments.items() if name != "reason"}
    try:
        if call.name in WINDOW:
            Reason.model_validate(call.arguments)
            WINDOW[call.name].model_validate(own)
        else:
            TOOLS[call.name].split(call.arguments)
    except (ValidationError, ValueError, TypeError, KeyError):
        return False
    return True


def leaves(value: object) -> Iterator[str | int | float]:
    """Every string and number inside a value, however deep."""
    if isinstance(value, dict):
        for inner in value.values():
            yield from leaves(inner)
    elif isinstance(value, list):
        for inner in value:
            yield from leaves(inner)
    elif isinstance(value, str | int | float) and not isinstance(value, bool):
        yield value


def forms(value: str | float) -> set[str]:
    """The ways a value may stand in a text: as written, inside JSON, a whole number bare."""
    out = {str(value)}
    if isinstance(value, float) and value == int(value):
        out.add(str(int(value)))
    if isinstance(value, str):
        out.add(json.dumps(value, ensure_ascii=False)[1:-1])
    return out


def cited(text: str, before: list[Unit], pointers: object) -> str:
    """The text of everything these pointers name: a unit by its stamp, a document where shown."""
    out = []
    for pointer in pointers if isinstance(pointers, list) else []:
        kind, _, name = str(pointer).partition("#")
        for unit in before:
            shown = kind == "document" and unit.kind == "result"
            if unit.pointer == name or (
                shown and f"document#{name}" in text[unit.start : unit.end]
            ):
                out.append(text[unit.start : unit.end])
    return "".join(out)


def figures(words: str) -> list[str]:
    """Every number in the words of two digits or more, its thousands commas taken out."""
    out = []
    run = ""
    for letter in words + " ":
        if letter in DIGITS or (letter in ".," and run and run[-1] in DIGITS):
            run += letter
            continue
        number = run.rstrip(".,").replace(",", "")
        if sum(one in DIGITS for one in number) > 1:
            out.append(number)
        run = ""
    return out


def stands(figure: str, view: str) -> bool:
    """Whether a figure is in view, as written or with its closing zeros dropped."""
    whole, _, part = figure.partition(".")
    kept = part.rstrip("0")
    short = f"{whole}.{kept}" if kept else whole
    return any(form in view for form in (figure, short, f"{whole}.0"))


def measured(reply: str, text: str, before: list[Unit]) -> Counter[str]:
    """What one reply holds: its calls and how they stand, its answer's figures and how they do."""
    calls, broken, words = blocks(reply)
    seen = "".join(text[u.start : u.end] for u in before if u.kind in ("result", "asked"))
    count: Counter[str] = Counter(blocks=len(calls) + broken, calls=len(calls))
    count["valid"] = sum(passes(call) for call in calls)
    count["made up"] = sum(call.name not in {*TOOLS, *WINDOW} for call in calls)
    for call in calls:
        if call.name != SERVICE:
            continue
        rests = cited(text, before, call.arguments.get("citations"))
        fields = call.arguments.items()
        own = [v for name, value in fields if name not in CARRIED for v in leaves(value)]
        count["values"] += len(own)
        count["picked"] += sum(any(form in rests for form in forms(v)) for v in own)
    if not calls:
        stated = figures(words)
        count["figures"] += len(stated)
        count["stated"] += sum(stands(one, seen) for one in stated)
    return count


def graded(rows: list[Row], replies: list[Reply]) -> dict[str, Counter[str]]:
    """Every reply measured, the student's and the teacher's, and the moves they share."""
    texts = {}
    for row in rows:
        texts[row["run_id"]] = task(*thoughtless(row["text"], [(a, b) for a, b in row["spans"]]))
    tally = {"student": Counter[str](), "teacher": Counter[str]()}
    for line in replies:
        text, kept = texts[line["run_id"]]
        a, b = kept[line["index"]]
        if line["student"] is None:
            tally["student"]["skipped"] += 1
            continue
        before = [unit for unit in units(text) if unit.end <= a]
        teacher, student = text[a:b], line["student"]
        tally["teacher"] += measured(teacher, text, before)
        tally["student"] += measured(student, text, before)
        theirs, mine = blocks(teacher)[0], blocks(student)[0]
        tally["student"]["replies"] += 1
        tally["student"]["moves"] += bool(theirs) == bool(mine)
        tally["student"]["first tool"] += bool(theirs and mine and theirs[0].name == mine[0].name)
        tally["student"]["teacher called"] += bool(theirs)
        tally["student"]["teacher answered"] += not theirs
        tally["student"]["answers"] += not theirs and not mine
    return tally


def share(part: int, whole: int) -> float:
    return part / whole if whole else 0.0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True, help="the exporter's runs, one JSON per line")
    parser.add_argument("--replies", required=True, help="what `check.py` wrote")
    args = parser.parse_args()
    rows = [json.loads(line) for line in Path(args.data).read_text().splitlines()]
    replies = [json.loads(line) for line in Path(args.replies).read_text().splitlines()]
    tally = graded(rows, replies)
    mine, theirs = tally["student"], tally["teacher"]
    lines = {
        "answers": (mine["answers"], mine["teacher answered"], None),
        "moves": (mine["moves"], mine["replies"], None),
        "valid": (mine["valid"], mine["blocks"], (theirs["valid"], theirs["blocks"])),
        "picked": (mine["picked"], mine["values"], (theirs["picked"], theirs["values"])),
        "stated": (mine["stated"], mine["figures"], (theirs["stated"], theirs["figures"])),
    }
    held = mine["made up"] == 0
    for name, (part, whole, teacher) in lines.items():
        met = share(part, whole) >= BARS[name]
        held = held and met
        beside = "" if teacher is None else f"   teacher {teacher[0]}/{teacher[1]}"
        mark, got = "PASS" if met else "FAIL", f"{part}/{whole} = {share(part, whole):.0%}"
        sys.stdout.write(f"{mark}  {name:8} {got}, bar {BARS[name]:.0%}{beside}\n")
    first, made = f"{mine['first tool']}/{mine['teacher called']}", mine["made up"]
    sys.stdout.write(
        f"      made-up tools {made}, same first tool {first}, skipped {mine['skipped']}\n"
    )
    sys.exit(0 if held else 1)


if __name__ == "__main__":
    main()
