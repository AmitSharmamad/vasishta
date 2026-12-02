# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""Kept runs graded by every grader, one per tool, and their counts added up.

    uv run --project vasishta python benchmark/grade.py prove
    uv run --project vasishta python benchmark/grade.py benchmark/runs/<record>.json ...

Each grader answers one count, and a score is right / (golden + extra) at every level: a grader,
a run, a tool over many runs, all of them. No service and no task is named here.
"""

import sys
from collections.abc import Callable
from pathlib import Path

from graders.answer import grader as answer
from graders.fetch import grader as fetch
from graders.install import grader as install
from graders.links import grader as links
from graders.rest import grader as rest
from graders.search import grader as search
from pydantic import BaseModel, ConfigDict
from shapes import TASKS, Count, Record, Task, total

HERE = Path(__file__).parent
#: This file's own proofs: whole runs, for what belongs to no grader.
PROOFS = HERE / "proofs.jsonl"
#: Every grader, one line each, under the name of its folder in `graders/`. A task names none
#: of them: its golden data gives each its work.
GRADERS: dict[str, Callable[[Task, Record], Count]] = {
    search.NAME: search.count,
    fetch.NAME: fetch.count,
    rest.NAME: rest.count,
    install.NAME: install.count,
    links.NAME: links.count,
    answer.NAME: answer.count,
}
#: The graders whose count must be full for a task to be done: its operations, what it
#: installs, and its final list. A wasted search or a link left uncited loses marks and leaves
#: a done task done.
DONE = (rest.NAME, install.NAME, answer.NAME)


class Grade(BaseModel):
    """One run's row of the table: each grader's count, less those with nothing to grade."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    counts: dict[str, Count]
    done: bool


class Proof[Expect](BaseModel):
    """One test: a task, a made-up run of it, and what must come back for it."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    name: str
    task: Task
    record: Record
    expect: Expect


def unasked(record: Record) -> dict[str, Count]:
    """Held calls of a tool that has no grader yet, by tool: each a change nobody asked for."""
    tools = [one.tool for one in record.held if one.tool not in GRADERS]
    return {tool: Count(right=0, golden=0, extra=tools.count(tool)) for tool in set(tools)}


def full(count: Count) -> bool:
    return count.right == count.golden and count.extra == 0


def grade(task: Task, record: Record) -> Grade:
    """One run under every grader; done when its operations and final list are full."""
    stray = unasked(record)
    counts = {name: count(task, record) for name, count in GRADERS.items()} | stray
    kept = {name: count for name, count in counts.items() if count.golden or count.extra}
    done = not stray and all(full(kept[name]) for name in DONE if name in kept)
    return Grade(counts=kept, done=done)


def told(name: str, count: Count) -> str:
    """A count as one line: its score, then what was counted; no score with nothing counted."""
    whole = count.golden + count.extra
    score = f"{count.right / whole:.2f}" if whole else "none"
    return f"  {name:<10} {score}  {count.right} of {count.golden} golden, {count.extra} extra"


def say(line: str) -> None:
    sys.stdout.write(line + "\n")


def proved(name: str, got: BaseModel, expect: BaseModel) -> bool:
    """One proof said: ok, or what was expected beside what came back."""
    say(f"{'ok  ' if got == expect else 'DIFF'} {name}")
    if got != expect:
        say(f"     expected {expect.model_dump_json()}")
        say(f"     got      {got.model_dump_json()}")
    return got == expect


def prove() -> bool:
    """Every grader against the proofs in its own folder, then whole runs against this file's."""
    passed = True
    for name, count in GRADERS.items():
        lines = (HERE / "graders" / name / "proofs.jsonl").read_text().splitlines()
        for proof in map(Proof[Count].model_validate_json, lines):
            got = count(proof.task, proof.record)
            passed = proved(f"{name}: {proof.name}", got, proof.expect) and passed
    for whole in map(Proof[Grade].model_validate_json, PROOFS.read_text().splitlines()):
        passed = proved(whole.name, grade(whole.task, whole.record), whole.expect) and passed
    return passed


def main() -> None:
    if sys.argv[1:] == ["prove"]:
        raise SystemExit(0 if prove() else 1)
    lines = TASKS.read_text().splitlines()
    tasks = {task.id: task for task in map(Task.model_validate_json, lines)}
    records = [Record.model_validate_json(Path(path).read_text()) for path in sys.argv[1:]]
    grades = [grade(tasks[record.task], record) for record in records]
    for record, got in zip(records, grades, strict=True):
        say(f"{record.task}: {'done' if got.done else 'not done'}")
        for name, count in got.counts.items():
            say(told(name, count))
        say(told("the run", total(got.counts.values())))
    names = sorted({name for got in grades for name in got.counts})
    say(f"all {len(grades)} runs: {sum(1 for got in grades if got.done)} done")
    for name in names:
        say(told(name, total(got.counts[name] for got in grades if name in got.counts)))
    say(told("everything", total(count for got in grades for count in got.counts.values())))


if __name__ == "__main__":
    main()
