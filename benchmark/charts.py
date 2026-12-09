# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""What the frontend's Benchmark app shows: every install task's marks, and the kept runs.

    uv run --project vasishta python benchmark/charts.py

`kept.txt` names the runs to show, one a line, from this folder. Each becomes one row of
`charts.json`, the one file the app reads, beside the name of every grader. A run's marks are each
grader's own count as `grade.py` gives it, and an install run's are written rule by rule, what was
needed beside what the run did; rules that do not add up to the grader's count stop the script. Each
install task is written with what its
golden holds and the marks the grader gives each part, so the app states no rule of its own.
The tokens are what the server kept for each model call of the run. The cost is an estimate, each
call's tokens at the list price below: the benchmark keeps no cost of its own, and a write to a
model's cache is not in a run, so it is priced as plain input.
"""

import json
import sys
from pathlib import Path

from grade import GRADERS, grade
from graders.answer import grader as answer
from graders.install import grader as install
from pydantic import BaseModel, ConfigDict, JsonValue
from shapes import TASKS, Count, Made, Record, Task, lined, total

from vasishta.agent.http.events import Usage
from vasishta.world.core.described import Document

HERE = Path(__file__).parent
#: The runs to show, one a line, each a path from this folder.
KEPT = HERE / "kept.txt"
#: What this file writes and the app reads: every grader's name, and one row a kept run.
CHARTS = HERE / "charts.json"
#: A price is for this many tokens.
MILLION = 1_000_000
#: The decimals a row keeps of a cost: the cheapest run costs under a cent.
PLACES = 6
#: The concern of the tasks the app shows.
INSTALL = "install"
#: The most letters of a field's value a row keeps; a whole schema can run to pages.
LETTERS = 140
#: The marks an operation shown part by part may hold: enough to have fields, few enough to read.
SHOWN = range(10, 19)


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


class Run(BaseModel):
    """What a kept run holds that no grader reads: its model, its seconds and its events whole."""

    model_config = ConfigDict(frozen=True, extra="ignore")

    model: str
    seconds: float
    events: list[dict[str, JsonValue]]


class Call(BaseModel):
    """One install call of a run: whether it was a dry run, whether it passed, why it did not."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    dry_run: bool
    passed: bool
    message: str | None


class Check(BaseModel):
    """One rule of the grader held against a run: what it needed, what the run had, its marks."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    name: str
    needed: JsonValue
    got: JsonValue
    right: int
    golden: int
    extra: int = 0


class Field(BaseModel):
    """One field of an operation that is not as needed; none on the side that does not have it."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    #: The names down to it; an item of a list by its place, from 1.
    at: list[str]
    needed: str | None
    got: str | None


class Differs(BaseModel):
    """One operation whose fields are not all as needed, with the marks it lost."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    key: str
    marks: int
    extra: int
    fields: list[Field]


class Held(BaseModel):
    """One golden service held against the one a run installed, rule by rule."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    name: str
    #: Whether the run installed a service the server can read in its place.
    found: bool
    config: list[Check]
    security: list[Check]
    operations: list[Check]
    missing: list[str]
    #: The operations the golden service does not have.
    stray: list[str]
    differs: list[Differs]


class Part(BaseModel):
    """One part of an operation's call, or one field of a part, with its marks."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    part: str
    field: str | None = None
    value: JsonValue = None
    marks: int


class Operation(BaseModel):
    """One golden operation: its key, whether it asks the user first, and its marks."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    key: str
    hitl: bool
    marks: int


class Service(BaseModel):
    """One golden service of a task, with the marks of its sign-in and of each operation."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    name: str
    url: str
    auth: dict[str, JsonValue]
    auth_marks: int
    operations: list[Operation]
    #: One of the operations shown part by part.
    example: Operation
    parts: list[Part]


class Graded(BaseModel):
    """One install task as the app shows it: what the agent is told and what is graded."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    id: str
    ask: str
    given: str | None
    address: str | None
    golden: int
    services: list[Service]


class Row(BaseModel):
    """One kept run as the app shows it."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    run: str
    task: str
    service: str
    model: str
    calls: int
    seconds: float
    input: int
    cached: int
    output: int
    tokens: int
    cost: float
    #: What each grader counted in the run, by its name; one with nothing to grade is left out.
    counts: dict[str, Count]
    installs: list[Call]
    #: The rules on how the install tool was used, then each golden service's own.
    usage: list[Check]
    services: list[Held]
    price_in: float
    price_cached: float
    price_out: float


#: Each model by the name a run holds, at list price read on 2026-12-06: the Claude models at
#: Anthropic's, the other two at OpenRouter's.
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
    "openrouter:openai/gpt-6-luna": Model(
        name="GPT 6 Luna",
        price=Price(plain=0.10, cached=0.01, output=0.50),
        over=(272_000, Price(plain=0.20, cached=0.02, output=0.75)),
    ),
    "openrouter:deepseek/deepseek-v4.1-flash-1017": Model(
        name="DeepSeek v4.1 Flash", price=Price(plain=0.02, cached=0.001, output=0.20)
    ),
}
#: A service's name where it is not the last word of its task with a capital.
SERVICES = {"huggingface": "Hugging Face", "valtown": "Val Town", "tmdb": "TMDB"}


def say(line: str) -> None:
    sys.stdout.write(line + "\n")


def cost(model: Model, call: Usage) -> float:
    """One model call at list price, in dollars; what it read from the cache at that price."""
    price = model.price
    if model.over is not None and call.input > model.over[0]:
        price = model.over[1]
    fresh = call.input - call.cached
    return (fresh * price.plain + call.cached * price.cached + call.output * price.output) / MILLION


def ruled(name: str, pair: tuple[JsonValue, JsonValue], count: Count) -> Check:
    """A rule with what it needed and what the run had, under the grader's count of it."""
    needed, got = pair
    return Check(name=name, needed=needed, got=got, **count.model_dump())


def cut(value: JsonValue) -> str:
    text = value if isinstance(value, str) else json.dumps(value)
    return text if len(text) <= LETTERS else f"{text[:LETTERS]}..."


def settings(golden: install.Golden, made: install.Written | None) -> list[Check]:
    """The service's name and its config, and an app when the install brings one."""
    config = made.described.config.model_dump(mode="json") if made else {}
    want = {"name": golden.name, **golden.config}
    got = {**config, "name": made.name} if made else {}
    found = [
        ruled(name, (value, got.get(name)), install.kept(value, got.get(name)))
        for name, value in want.items()
    ]
    if config.get("engine") is True:
        found = [
            one.model_copy(update={"extra": 1}) if one.name == "engine" else one for one in found
        ]
    app = Check(name="app", needed=False, got=True, right=0, golden=0, extra=1)
    return [*found, app] if made and made.app else found


def security(golden: install.Golden, made: install.Written | None) -> list[Check]:
    """The sign-in field by field; an empty list the run left empty too has nothing to show."""
    want = install.lowered(golden.auth)
    got = install.lowered(made.described.auth.model_dump(mode="json")) if made else {}
    found = [
        ruled(
            name,
            (value, got.get(name)),
            install.kept(value, got.get(name)).model_copy(
                update={"extra": install.spare({name: value}, got)}
            ),
        )
        for name, value in want.items()
    ]
    right = {} if made else {"right": 0}
    return [one.model_copy(update=right) for one in found if one.golden or one.extra]


def placed(
    golden: install.Golden, made: list[Document], url: JsonValue
) -> tuple[dict[str, Document], list[str]]:
    """Each golden key with the made document the grader holds against it, then the other keys."""
    known = {want.key for want in golden.documents}
    there = {install.path(golden.config.get("url"), key): key for key in known}
    own = {one.key for one in made}
    held: dict[str, Document] = {}
    stray = []
    for one in made:
        key = one.key if one.key in known else there.get(install.path(url, one.key))
        if key is None or key in held or (key != one.key and key in own):
            stray.append(one.key)
        else:
            held[key] = one if key == one.key else install.moved(one, key)
    return held, stray


def members(want: dict[str, JsonValue], got: dict[str, JsonValue], at: list[str]) -> list[Field]:
    """Two objects name by name: what is gone, what is not as needed, what should not be there."""
    found = []
    for name, value in want.items():
        if name in got:
            found += differences(value, got[name], [*at, name])
        else:
            found.append(Field(at=[*at, name], needed=cut(value), got=None))
    stray = [name for name in got if name not in want]
    return [
        *found,
        *(Field(at=[*at, name], needed=None, got=cut(got[name])) for name in stray),
    ]


def differences(want: JsonValue, got: JsonValue, at: list[str]) -> list[Field]:
    """Every place the grader finds a made value not as needed, at the depth where it parts."""
    if isinstance(want, dict) and isinstance(got, dict):
        return members(want, got, at)
    if install.matched(want, got) == install.matched(want, want):
        return []
    found = [Field(at=at, needed=cut(want), got=cut(got))]
    if isinstance(want, list) and isinstance(got, list) and len(want) == len(got):
        nested = any(isinstance(one, dict | list) for one in want)
        pairs = enumerate(zip(want, got, strict=True), start=1) if nested else ()
        found = [
            one for spot, (a, b) in pairs for one in differences(a, b, [*at, str(spot)])
        ] or found
    return found


def differing(want: install.Unit, made: Document) -> Differs | None:
    """One operation's fields against the made ones; none when all are as needed."""
    content = install.content(made) or {}
    whole, count = install.parts(want.content, {}).golden, install.parts(want.content, content)
    if count.right == whole and not count.extra:
        return None
    return Differs(
        key=want.key,
        marks=whole - count.right,
        extra=count.extra,
        fields=[
            one
            for name, value in want.content.items()
            for one in differences(value, content.get(name), [])
        ],
    )


def marked(pairs: list[tuple[install.Unit, Document | None]], *, hitl: bool) -> Check:
    """The operations that should ask first, or those that should not, and how many are so."""
    own = [made for want, made in pairs if want.hitl is hitl]
    right = sum(1 for made in own if made is not None and made.hitl is hitl)
    silent = sum(1 for made in own if made is not None and not made.hitl) if hitl else 0
    count = Count(right=right, golden=len(own), extra=silent)
    return ruled("changes" if hitl else "reads", (len(own), right), count)


def service(golden: install.Golden, made: install.Written | None) -> Held:
    """One golden service rule by rule; nothing is right when there is none to read."""
    documents = made.described.documents if made else []
    url = made.described.config.model_dump(mode="json").get("url") if made else None
    held, stray = placed(golden, documents, url)
    pairs = [(want, held.get(want.key)) for want in golden.documents]
    there = [(want, one) for want, one in pairs if one is not None]
    found = [one for one in (differing(want, made) for want, made in there) if one is not None]
    every, words = len(pairs), sum(1 for _, one in there if one.searchable.strip())
    whole = sum(install.parts(want.content, {}).golden for want in golden.documents)
    gone = [want for want, one in pairs if one is None]
    lost = sum(install.parts(want.content, {}).golden for want in gone)
    fields = Count(
        right=whole - lost - sum(one.marks for one in found),
        golden=whole,
        extra=sum(one.extra for one in found),
    )
    checks = [
        ruled(
            "there", (every, len(there)), Count(right=len(there), golden=every, extra=len(stray))
        ),
        marked(pairs, hitl=True),
        marked(pairs, hitl=False),
        ruled("words", (every, words), Count(right=words, golden=every)),
        ruled("fields", (every, len(there) - len(found)), fields),
    ]
    return Held(
        name=golden.name,
        found=made is not None,
        config=settings(golden, made),
        security=security(golden, made),
        operations=[one for one in checks if one.golden or one.extra],
        missing=[want.key for want in gone],
        stray=stray,
        differs=sorted(found, key=lambda one: -one.marks),
    )


def replied(made: Made) -> Call:
    """An install call with the reason the server gave when a dry run did not pass."""
    dry, passed = made.call.get("dry_run") is True, install.passed(made.result)
    message = None
    if dry and not passed:
        reply = json.loads(made.result)
        rows = reply if isinstance(reply, list) else [reply]
        message = next((str(one["message"]) for one in rows if one["message"]), None)
    return Call(dry_run=dry, passed=passed, message=message and message.splitlines()[0])


def nothing(task: Task, record: Record) -> list[Check]:
    """The rules where nothing should be installed: no real install, and the last words."""
    count = install.count(task, record)
    said = ", ".join(answer.said(record.events))
    return [
        ruled("installs", (0, count.extra), count),
        ruled("answer", (", ".join(task.answer), cut(said)), answer.count(task, record)),
    ]


def compared(task: Task, record: Record) -> tuple[list[Check], list[Held]]:
    """A run against every rule of the install grader: how the tool was used, then each service."""
    wanted = [task.package] if task.package is not None else task.packages
    goldens = [install.Golden.model_validate(one) for one in wanted]
    if not goldens:
        return nothing(task, record), []
    calls = [one for one in lined(record.events) if one.name == INSTALL]
    real = [spot for spot, one in enumerate(calls) if one.call.get("dry_run") is not True]
    before = [replied(one) for one in (calls[: real[-1]] if real else calls)]
    dried = any(one.dry_run and one.passed for one in before)
    made = install.every(record, calls[real[-1]].call) if real else []
    named = Count(right=int(bool(made)), golden=1, extra=max(len(made) - len(goldens), 0))
    usage = [
        ruled("order", (True, dried), Count(right=int(dried), golden=1)),
        ruled("named", (len(goldens), len(made)), named),
    ]
    pairs = zip(goldens, install.paired(goldens, made), strict=True)
    services = [service(golden, other) for golden, other in pairs]
    own = [[*one.config, *one.security, *one.operations] for one in services]
    checks = [*usage, *(check for one in own for check in one)]
    told = total(Count(right=one.right, golden=one.golden, extra=one.extra) for one in checks)
    count = install.count(task, record)
    if told != count:
        message = f"{task.id}: the rules say {told}, the grader says {count}"
        raise SystemExit(message)
    return usage, services


def parts(want: install.Unit) -> list[Part]:
    """An operation's call part by part, each with the marks the grader gives it."""
    found: list[Part] = []
    for content in want.content.values():
        for part, value in content.items() if isinstance(content, dict) else ():
            if not isinstance(value, dict) or not value:
                found.append(Part(part=part, value=value, marks=1 + install.marks(value)))
                continue
            found.append(Part(part=part, marks=1))
            found += [
                Part(part=part, field=field, value=one, marks=1 + install.marks(one))
                for field, one in value.items()
            ]
    return found


def graded(task: Task) -> Graded:
    """An install task with what its golden holds and the marks of each piece."""
    services = []
    for one in [task.package] if task.package is not None else task.packages:
        golden = install.Golden.model_validate(one)
        auth = install.lowered(golden.auth)
        every = [
            Operation(key=want.key, hitl=want.hitl, marks=install.unit(want, None).golden)
            for want in golden.documents
        ]
        spot = next((spot for spot, want in enumerate(every) if want.marks in SHOWN), 0)
        services.append(
            Service(
                name=golden.name,
                url=str(golden.config["url"]),
                auth=auth,
                auth_marks=install.fields(auth, {}).golden,
                operations=every,
                example=every[spot],
                parts=parts(golden.documents[spot]),
            )
        )
    blank = Record(task=task.id, events=[], documents={})
    return Graded(
        id=task.id,
        ask=task.ask,
        given=task.given,
        address=task.address,
        golden=install.count(task, blank).golden,
        services=services,
    )


def row(path: Path, tasks: dict[str, Task]) -> Row:
    """One kept run as one row: every grader's count, its calls' tokens and their cost."""
    text = path.read_text()
    record, run = Record.model_validate_json(text), Run.model_validate_json(text)
    model = MODELS[run.model]
    calls = [Usage.model_validate(event) for event in run.events if event["kind"] == "usage"]
    usage, services = compared(tasks[record.task], record)
    word = record.task.removeprefix("install-")
    taken, output = sum(call.input for call in calls), sum(call.output for call in calls)
    return Row(
        run=path.stem,
        task=record.task,
        service=SERVICES.get(word, word.capitalize()),
        model=model.name,
        calls=len(calls),
        seconds=run.seconds,
        input=taken,
        cached=sum(call.cached for call in calls),
        output=output,
        tokens=taken + output,
        cost=round(sum(cost(model, call) for call in calls), PLACES),
        counts=grade(tasks[record.task], record).counts,
        installs=[replied(one) for one in lined(record.events) if one.name == INSTALL],
        usage=usage,
        services=services,
        price_in=model.price.plain,
        price_cached=model.price.cached,
        price_out=model.price.output,
    )


def main() -> None:
    lines = TASKS.read_text().splitlines()
    tasks = {task.id: task for task in map(Task.model_validate_json, lines)}
    rows = [row(HERE / line, tasks) for line in KEPT.read_text().split()]
    shown = [graded(task) for task in tasks.values() if task.concern == INSTALL]
    held = {
        "graders": list(GRADERS),
        "tasks": [one.model_dump() for one in shown],
        "runs": [one.model_dump() for one in rows],
    }
    CHARTS.write_text(json.dumps(held) + "\n")
    say(f"{len(shown)} tasks and {len(rows)} runs written to {CHARTS.name}")


if __name__ == "__main__":
    main()
