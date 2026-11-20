# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""A task's expected changes against what Slack shows, and the proof that this grader can tell.

    PYTHONPATH=dataset/services/slack uv run --project vasishta python benchmark/grade.py prove

A task passes when every change it expects is among the differences from the loaded records, and
no other difference is left. No model is asked anything.
"""

import os
import sys
from functools import partial
from pathlib import Path
from typing import Literal

import httpx
import load
import records
from calls import Call, called, filled
from pydantic import BaseModel, ConfigDict
from state import Found, Stood, stood, undone

TASKS = Path(__file__).parent / "tasks" / "slack.jsonl"


class Record(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class Change(Record):
    """One change a task expects; a field left out is not compared."""

    kind: Literal["reaction", "pin", "reply", "post", "topic", "channel"]
    channel: str | None = None
    message: str | None = None
    name: str | None = None
    #: What the new text must contain, each as it would be written.
    says: tuple[str, ...] = ()


class Sent(BaseModel):
    """A gold `rest` call's own fields, as the proof sends them to Slack."""

    model_config = ConfigDict(extra="ignore")

    endpoint: str
    query_params: dict[str, str] = {}
    body: dict[str, str] = {}


class Task(Record):
    key: str
    ask: str
    changes: tuple[Change, ...]
    #: The calls that solve the task, in their order, each as the agent's own tool call with our
    #: keys for ids; the proof runs them, the agent never sees them.
    gold: tuple[Call, ...]


class Grade(Record):
    task: str
    passed: bool
    missing: tuple[str, ...]
    extra: tuple[str, ...]


def tasks() -> dict[str, Task]:
    rows = [Task.model_validate_json(line) for line in TASKS.read_text().splitlines()]
    return {one.key: one for one in rows}


def plain(text: str) -> str:
    """Text as compared: case and the commas of a number set aside."""
    return text.casefold().replace(",", "")


def met(change: Change, found: Found) -> bool:
    """Whether one difference is the change expected: its kind, its place, its name, its words."""
    placed = (change.channel, found.channel), (change.message, found.message)
    return (
        change.kind == found.kind
        and all(wanted is None or wanted == got for wanted, got in placed)
        and (change.name is None or change.name == found.name)
        and all(plain(one) in plain(found.text) for one in change.says)
    )


def worded(found: Found) -> str:
    where = found.message or found.channel
    return f"{found.kind} on {where}: {found.name or found.text}"


def graded(task: Task, found: list[Found]) -> Grade:
    """Each expected change matched to one difference; what is left over is extra."""
    left = list(found)
    missing: list[str] = []
    for change in task.changes:
        match = next((one for one in left if met(change, one)), None)
        if match is None:
            missing.append(change.model_dump_json(exclude_none=True))
        else:
            left.remove(match)
    extra = tuple(worded(one) for one in left)
    return Grade(
        task=task.key, passed=not missing and not extra, missing=tuple(missing), extra=extra
    )


def ids(at: Stood) -> dict[str, str]:
    """The id Slack gave each of our keys at load: a channel's, a message's."""
    return {**at.channels, **at.stamps}


def applied(http: httpx.Client, call: Call, at: Stood) -> None:
    """One gold call sent, each of our keys replaced by the id Slack gave at load."""
    sent = Sent.model_validate(filled(call.call, ids(at)))
    load.call(http, sent.endpoint.removeprefix("/"), **sent.query_params, **sent.body)


#: One change nobody asked for, made beside the gold calls to see the grader refuse it.
SABOTAGE = Call(
    name="rest",
    call={
        "service": "slack",
        "method": "POST",
        "endpoint": "/reactions.add",
        "body": {"channel": "random", "timestamp": "random-01", "name": "x"},
    },
)


def sure(task: Task) -> bool:
    """Whether the grading of calls can tell: none fails, the gold calls pass, another fails."""
    blank = called(task.gold, [], {})
    gold = called(task.gold, task.gold, {})
    other = called(task.gold, [SABOTAGE], {})
    return (blank.arguments, gold.arguments, other.arguments) == (0, len(task.gold), 0)


def proven(http: httpx.Client, slack: records.Slack, task: Task, calls: tuple[Call, ...]) -> Grade:
    """The calls made on Slack as loaded, the grade of what they left, and Slack put back."""
    at = stood(http, slack)
    if at.found:
        message = f"Slack is not as loaded: {[worded(one) for one in at.found]}"
        raise SystemExit(message)
    for call in calls:
        applied(http, call, at)
    after = stood(http, slack)
    grade = graded(task, after.found)
    undone(http, slack, after.found)
    return grade


def prove(http: httpx.Client, slack: records.Slack) -> None:
    """Every task three ways with no model: blank fails, gold passes, a sabotaged run fails."""
    for task in tasks().values():
        blank = graded(task, [])
        gold = proven(http, slack, task, task.gold)
        spoiled = proven(http, slack, task, (*task.gold, SABOTAGE))
        told = (blank.passed, gold.passed, spoiled.passed) == (False, True, False)
        load.say(f"{task.key}: blank fails {not blank.passed}, gold passes {gold.passed}")
        load.say(f"{task.key}: sabotaged fails {not spoiled.passed}, extra {list(spoiled.extra)}")
        apart = sure(task)
        load.say(f"{task.key}: calls told apart {apart}")
        if not (told and apart):
            message = f"{task.key}: the grader cannot tell"
            raise SystemExit(message)
    left = stood(http, slack).found
    load.say(f"Slack is as loaded again: {not left}")


def main() -> None:
    slack = records.read()
    with httpx.Client(auth=partial(load.sign, os.environ[load.TOKEN]), timeout=30) as http:
        {"prove": prove}[sys.argv[1]](http, slack)


if __name__ == "__main__":
    main()
