"""What the frontend's Benchmark app shows: every install task, and every kept run graded again.

    cd benchmark && uv run --project ../vasishta python charts.py

Each run is graded by the install grader as it is today, so a change to the grader shows at once.
The cost is an estimate: each model call's tokens at the list price below.
"""

import base64
import json
from pathlib import Path

from pydantic import BaseModel, ConfigDict, JsonValue
from run import APPS, RUNS, Task, handed
from world.install.grader import (
    Event,
    Grader,
    Install,
    Service,
    dry_run_first,
    earned,
    names,
    open_service,
    read_installs,
)

from vasishta.world.core.refusals import Refused

HERE = Path(__file__).parent
TASKS = HERE / "world/install/tasks.jsonl"
#: The one file the frontend reads, beside this one.
CHARTS = HERE / "charts.json"
#: A price is for this many tokens.
MILLION = 1_000_000


class Price(BaseModel):
    """Dollars for a million tokens: plain input, input read from the model's cache, output."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    plain: float
    cached: float
    output: float


class Model(BaseModel):
    """A model as the charts name it, at its list price."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    name: str
    price: Price
    #: A call whose prompt is over a size is priced apart: that size in tokens, then its price.
    over: tuple[int, Price] | None = None


MODELS = {
    "anthropic:claude-opus-5-5": Model(
        name="Opus 5.5", price=Price(plain=4.0, cached=0.20, output=20.0)
    ),
    "anthropic:claude-sonnet-5-5": Model(
        name="Sonnet 5.5", price=Price(plain=2.0, cached=0.10, output=10.0)
    ),
    "anthropic:claude-haiku-5-5": Model(
        name="Haiku 5.5",
        price=Price(plain=0.10, cached=0.01, output=0.50),
        over=(100_000, Price(plain=0.50, cached=0.05, output=2.50)),
    ),
    "openrouter:deepseek/deepseek-v4.1-flash-1214": Model(
        name="DeepSeek v4.1 Flash", price=Price(plain=0.02, cached=0.001, output=0.20)
    ),
}


class Usage(BaseModel):
    """The tokens of one model call, as the server keeps them in a run."""

    kind: str
    input: int = 0
    cached: int = 0
    output: int = 0


class Kept(BaseModel):
    """A run as `run.py` keeps it."""

    model: str
    events: list[dict[str, JsonValue]]
    files: dict[str, str]


class OperationRow(BaseModel):
    key: str
    hitl: bool
    fields: int


class ServiceRow(BaseModel):
    """A right service, with its mandatory marks (the score) and its optional ones (the fields)."""

    name: str
    url: str
    auth: dict[str, JsonValue]
    operations: list[OperationRow]
    mandatory: int
    optional: int


class TaskRow(BaseModel):
    """A task: its ask, and the files it is handed by their place in the ask."""

    name: str
    ask: str
    given: dict[str, str]
    #: Each file's name as the agent finds it: a folder arrives as one zip.
    handed: dict[str, str]
    services: list[ServiceRow]


class CallRow(BaseModel):
    """One install call: dry or real, the services it named, and those that passed."""

    dry_run: bool
    names: list[str]
    passed: list[str]


class FieldRow(BaseModel):
    """One field the run wrote other than needed; `got` is none where it has no such field."""

    key: str
    field: str
    needed: str
    got: str | None


class HeldRow(BaseModel):
    """One right service held against the one the run installed."""

    name: str
    found: bool
    url: str
    auth: dict[str, JsonValue]
    dry_run_first: bool
    earned: int
    missing: list[str]
    invented: list[str]
    asks: list[str]
    fields_right: int
    differs: list[FieldRow]


class Tokens(BaseModel):
    input: int
    cached: int
    output: int


class RunRow(BaseModel):
    run: str
    task: str
    model: str
    cost: float
    tokens: Tokens
    calls: float
    access: float
    operations: float
    hitl: float
    fields: float
    score: float
    done: bool
    installs: list[CallRow]
    services: list[HeldRow]


class Charts(BaseModel):
    tasks: list[TaskRow]
    runs: list[RunRow]


def main() -> None:
    tasks = {
        task.name: task for task in map(Task.model_validate_json, TASKS.read_text().splitlines())
    }
    runs = []
    for path in sorted(RUNS.glob("*.json"), key=lambda path: path.stat().st_mtime):
        task = tasks.get(path.stem.rpartition("-benchmark_")[0])
        if task is None:
            continue
        try:
            runs.append(run_row(path, task))
        except Refused as refused:
            print(f"left out {path.name}: today's server cannot read it, {refused}")
    charts = Charts(tasks=[task_row(task) for task in tasks.values()], runs=runs)
    CHARTS.write_text(charts.model_dump_json(indent=1))
    print(f"{len(charts.tasks)} tasks and {len(runs)} runs in {CHARTS}")


def task_row(task: Task) -> TaskRow:
    return TaskRow(
        name=task.name,
        ask=task.ask,
        given=task.given,
        handed={place: handed(APPS / path)[0] for place, path in task.given.items()},
        services=[service_row(service) for service in task.golden],
    )


def service_row(service: Service) -> ServiceRow:
    operations = [
        OperationRow(key=one.key, hitl=one.hitl, fields=fields_of(service, one.key))
        for one in service.documents
    ]
    return ServiceRow(
        name=service.name,
        url=service.url,
        auth=service.auth,
        operations=operations,
        mandatory=1 + len(service.mandatory),
        optional=len(service.fields),
    )


def fields_of(service: Service, key: str) -> int:
    return sum(1 for mark in service.fields if mark[0] == key)


def run_row(path: Path, task: Task) -> RunRow:
    """A kept run, graded again; refused when the server today cannot read what it installed."""
    kept = Kept.model_validate_json(path.read_text())
    if kept.model not in MODELS:
        message = f"{path.name}: add {kept.model} and its list price to MODELS"
        raise SystemExit(message)
    trace = [Event.model_validate(event) for event in kept.events]
    files = {name: base64.b64decode(data) for name, data in kept.files.items()}
    grade = Grader(task.golden).grade(trace, files)
    installs = read_installs(trace)
    usage = [Usage.model_validate(event) for event in kept.events if event["kind"] == "usage"]
    return RunRow(
        run=path.stem,
        task=task.name,
        model=MODELS[kept.model].name,
        cost=cost(MODELS[kept.model], usage),
        tokens=Tokens(
            input=sum(one.input for one in usage),
            cached=sum(one.cached for one in usage),
            output=sum(one.output for one in usage),
        ),
        calls=grade.calls,
        access=grade.access,
        operations=grade.operations,
        hitl=grade.hitl,
        fields=grade.fields,
        score=grade.score,
        done=grade.done,
        installs=[call_row(install) for install in installs],
        services=[held_row(golden, installs, files) for golden in task.golden],
    )


def cost(model: Model, usage: list[Usage]) -> float:
    """Dollars for every call of a run, each at the price for its prompt's size."""
    dollars = 0.0
    for call in usage:
        price = model.price
        if model.over and call.input > model.over[0]:
            price = model.over[1]
        plain = call.input - call.cached
        dollars += plain * price.plain + call.cached * price.cached + call.output * price.output
    return dollars / MILLION


def call_row(install: Install) -> CallRow:
    named = sorted(one.name for one in install.outcomes)
    return CallRow(dry_run=install.dry_run, names=named, passed=sorted(names([install])))


def held_row(golden: Service, installs: list[Install], files: dict[str, bytes]) -> HeldRow:
    real_runs = [install for install in installs if not install.dry_run]
    made = open_service(golden.name, real_runs, files)
    passed = dry_run_first(golden.name, installs)
    wanted = {one.key for one in golden.documents}
    found = {one.key for one in made.documents}
    return HeldRow(
        name=golden.name,
        found=bool(made.documents),
        url=made.url,
        auth=made.auth,
        dry_run_first=passed,
        earned=earned(golden, made, dry_run_passed=passed),
        missing=sorted(wanted - found),
        invented=sorted(found - wanted),
        asks=asking_wrongly(golden, made),
        fields_right=sum(made.fields.get(mark) == value for mark, value in golden.fields.items()),
        differs=differs(golden, made),
    )


def asking_wrongly(golden: Service, made: Service) -> list[str]:
    """The operations the run has whose asking first is not as needed."""
    found = {one.key: one.hitl for one in made.documents}
    return [one.key for one in golden.documents if found.get(one.key, one.hitl) != one.hitl]


def differs(golden: Service, made: Service) -> list[FieldRow]:
    """The fields of the operations the run has that are not as needed."""
    found = {one.key for one in made.documents}
    rows = []
    for mark, value in golden.fields.items():
        got = made.fields.get(mark)
        if mark[0] in found and got != value:
            rows.append(
                FieldRow(
                    key=mark[0],
                    field=".".join(mark[1:]),
                    needed=written(value),
                    got=None if got is None else written(got),
                )
            )
    return rows


def written(mark: JsonValue) -> str:
    """A field's mark, its name and its type, as one line."""
    assert isinstance(mark, list)
    name, kind = mark
    return f"{name}: {json.dumps(kind)}"


if __name__ == "__main__":
    main()
