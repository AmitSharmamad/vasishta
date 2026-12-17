"""The install grader: what the agent installed, held against the golden."""

# part  = right / (golden + penalties), for calls, access, operations and hitl
# score = the average of the four parts, or 0 when access is wrong
# done  = a score of 1

import sys
from dataclasses import dataclass
from itertools import takewhile
from statistics import mean

from pydantic import BaseModel, JsonValue, TypeAdapter, ValidationError

from vasishta.agent.tools.world.install import Outcome
from vasishta.world.packages.manifest import opened
from vasishta.world.services.install import InstallCall, Spec
from vasishta.world.services.publish import describe

type Marks = dict[tuple[str, ...], JsonValue]


@dataclass(frozen=True)
class Grader:
    golden: "Service"

    def grade(self, trace: "list[Event]", files: dict[str, bytes]) -> "Grade":
        golden = self.golden
        installs = read_installs(trace)
        dry_runs = [install for install in installs if install.dry_run]
        real_runs = [install for install in installs if not install.dry_run]
        dry_runs_first = list(takewhile(lambda install: install.dry_run, installs))
        made = open_service(golden.name, real_runs, files)

        dry_run_passed = golden.name in names(dry_runs_first)
        too_many = max(0, len(dry_runs) - 3) + max(0, len(real_runs) - 1)
        unasked = len(names(real_runs) - {golden.name})
        unreal = len(made.operations.keys() - golden.operations.keys())

        calls = dry_run_passed / (1 + too_many + unasked)
        access = part(golden.access, made.access, penalties=0)
        operations = part(golden.operations, made.operations, penalties=unreal)
        hitl = part(golden.hitl, made.hitl, penalties=0)

        score = mean([calls, access, operations, hitl]) if access == 1 else 0
        return Grade(calls, access, operations, hitl, score, done=score == 1)


@dataclass(frozen=True)
class Grade:
    calls: float
    access: float
    operations: float
    hitl: float
    score: float
    done: bool


def part(golden: Marks, made: Marks, penalties: int) -> float:
    right = sum(made.get(mark) == value for mark, value in golden.items())
    return right / (len(golden) + penalties)


class Content(BaseModel):
    api: dict[str, JsonValue] = {}


class Document(BaseModel):
    key: str
    hitl: bool
    api: dict[str, JsonValue]


class Service(BaseModel):
    name: str
    url: str = ""
    auth: dict[str, JsonValue] = {}
    documents: list[Document] = []

    @property
    def access(self) -> Marks:
        return {("url",): self.url, ("auth",): self.auth}

    @property
    def operations(self) -> Marks:
        """One mark an operation, and one for each field it takes."""
        marks: Marks = {}
        for document in self.documents:
            marks[(document.key,)] = True
            for place, shape in document.api.items():
                if isinstance(shape, dict):
                    for field, kind in shape.items():
                        mark = (document.key, place, field.removesuffix("?"))
                        marks[mark] = [field, unordered(kind)]
        return marks

    @property
    def hitl(self) -> Marks:
        return {(document.key,): document.hitl for document in self.documents}


def unordered(kind: JsonValue) -> JsonValue:
    """A field's type with its choices sorted, since their order means nothing."""
    if isinstance(kind, dict):
        return {name: unordered(inner) for name, inner in kind.items()}
    if isinstance(kind, list):
        return sorted([unordered(choice) for choice in kind], key=str)
    return kind


class Event(BaseModel):
    """One event of the trace; a call and its result carry the same id."""

    kind: str
    id: str = ""
    name: str = ""
    call: dict[str, JsonValue] = {}
    result: str = ""


@dataclass(frozen=True)
class Install:
    call: dict[str, JsonValue]
    outcomes: list[Outcome]

    @property
    def dry_run(self) -> bool:
        return self.call.get("dry_run") is True


def read_installs(trace: list[Event]) -> list[Install]:
    results = {event.id: event.result for event in trace if event.kind == "tool_result"}
    return [
        Install(event.call, parsed(list[Outcome], results.get(event.id, ""), []))
        for event in trace
        if event.kind == "tool_call" and event.name == "install"
    ]


def parsed[Kind](kind: type[Kind], text: str, otherwise: Kind) -> Kind:
    """The text as what it should hold: a call's outcomes, or an operation's shape."""
    try:
        return TypeAdapter(kind).validate_json(text)
    except ValidationError:
        return otherwise


def names(installs: list[Install]) -> set[str]:
    """The services that passed a dry run, or went in."""
    return {one.name for install in installs for one in install.outcomes if one.installed}


def open_service(name: str, installs: list[Install], files: dict[str, bytes]) -> Service:
    """The service as it went in last; an empty one when it never did."""
    service = Service(name=name)
    for install in installs:
        if name in names([install]):
            call = InstallCall.model_validate(install.call, extra="ignore")
            jobs: list[Spec | str] = [*call.specs, *call.packages]
            place = [one.name for one in install.outcomes].index(name)
            service = read_service(name, jobs[place], str(call.tool), files)
    return service


def read_service(name: str, job: Spec | str, tool: str, files: dict[str, bytes]) -> Service:
    """A spec or a package, opened as the server itself opens it."""
    if isinstance(job, Spec):
        read = describe(tool, files[job.file].decode())
    else:
        half = opened(files[job], sys.maxsize).service
        assert half is not None
        read = half.described()
    return Service(
        name=name,
        url=read.config.model_dump(mode="json")["url"],
        auth=read.auth.model_dump(mode="json", exclude={"allowed_headers"}),
        documents=[
            Document(key=one.key, hitl=one.hitl, api=parsed(Content, one.content, Content()).api)
            for one in read.documents
        ],
    )
