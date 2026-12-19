"""The install grader: what the agent installed, held against the golden."""

# mandatory = the dry run first, the address, the sign-in, each operation and its hitl
# optional  = the fields each operation takes
# part   = right / golden, for access, operations, hitl and fields;
#          calls = the dry runs that came first / (services + penalties)
# score  = right / (golden + penalties) over every mandatory mark of every service asked for;
#          a service whose access is wrong gets none
# penalties = each dry run over 3 a service, each install over 1 a service,
#             each service the ask did not name; nothing else
# done   = a score of 1; the fields never fail a run
# an operation is told by where its call goes: the address's path joined to the key,
# with the names of the path fields left out
# what is installed beyond the golden neither earns nor costs
# a sign-in is held to the letter, but its sign-in page may carry more parameters

import sys
from dataclasses import dataclass
from itertools import takewhile
from urllib.parse import parse_qsl, urlsplit

from pydantic import BaseModel, JsonValue, TypeAdapter, ValidationError

from vasishta.agent.tools.world.install import Outcome
from vasishta.world.packages.manifest import opened
from vasishta.world.services.install import InstallCall, Spec
from vasishta.world.services.publish import describe

type Marks = dict[tuple[str, ...], JsonValue]


@dataclass(frozen=True)
class Grader:
    golden: "list[Service]"

    def grade(self, trace: "list[Event]", files: dict[str, bytes]) -> "Grade":
        installs = read_installs(trace)
        dry_runs = [install for install in installs if install.dry_run]
        real_runs = [install for install in installs if not install.dry_run]
        asked = [golden.name for golden in self.golden]
        made = [open_service(name, real_runs, files) for name in asked]
        passed = [dry_run_first(name, installs) for name in asked]
        pairs = [
            (joined(golden), joined(eased(golden, found)))
            for golden, found in zip(self.golden, made, strict=True)
        ]

        too_many = max(0, len(dry_runs) - 3 * len(asked)) + max(0, len(real_runs) - len(asked))
        unasked = len(names(real_runs) - set(asked))
        penalties = too_many + unasked

        calls = sum(passed) / (len(asked) + too_many + unasked)
        access = part([(golden.access, found.access) for golden, found in pairs])
        operations = part([(golden.operations, found.operations) for golden, found in pairs])
        hitl = part([(golden.hitl, found.hitl) for golden, found in pairs])
        fields = part([(golden.fields, found.fields) for golden, found in pairs])

        got = sum(earned(*pair, dry_run_passed=ok) for pair, ok in zip(pairs, passed, strict=True))
        marks = sum(1 + len(golden.mandatory) for golden in self.golden)
        score = got / (marks + penalties)
        return Grade(calls, access, operations, hitl, fields, score, done=score == 1)


@dataclass(frozen=True)
class Grade:
    calls: float
    access: float
    operations: float
    hitl: float
    fields: float
    score: float
    done: bool


def part(pairs: list[tuple[Marks, Marks]]) -> float:
    """The marks that are right, of the golden's, over every service asked for."""
    golden = sum(len(wanted) for wanted, _ in pairs)
    return sum(right(wanted, found) for wanted, found in pairs) / golden


def right(golden: Marks, made: Marks) -> int:
    return sum(made.get(mark) == value for mark, value in golden.items())


def earned(golden: "Service", made: "Service", *, dry_run_passed: bool) -> int:
    """The mandatory marks a service gets; none when its address or sign-in is wrong."""
    if made.access != golden.access:
        return 0
    return dry_run_passed + right(golden.mandatory, made.mandatory)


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
        return {(document.key,): True for document in self.documents}

    @property
    def fields(self) -> Marks:
        """One mark for each field an operation takes."""
        marks: Marks = {}
        for document in self.documents:
            for place, shape in document.api.items():
                if isinstance(shape, dict):
                    for field, kind in shape.items():
                        mark = (document.key, place, field.removesuffix("?"))
                        marks[mark] = [field, unordered(kind)]
        return marks

    @property
    def hitl(self) -> Marks:
        return {(document.key, "hitl"): document.hitl for document in self.documents}

    @property
    def mandatory(self) -> Marks:
        """The address, the sign-in, each operation and its hitl; the dry run first is one more."""
        return {**self.access, **self.operations, **self.hitl}


def eased(golden: Service, made: Service) -> Service:
    """The made service; a sign-in page that is the golden's with more parameters reads as it."""
    if not same_page(made.auth.get("authorize_url"), golden.auth.get("authorize_url")):
        return made
    auth = {**made.auth, "authorize_url": golden.auth["authorize_url"]}
    return made.model_copy(update={"auth": auth})


def same_page(made: JsonValue, golden: JsonValue) -> bool:
    """Whether a sign-in page is the golden's, with the golden's parameters and any more."""
    if not isinstance(made, str) or not isinstance(golden, str):
        return False
    ours, wanted = urlsplit(made), urlsplit(golden)
    same_address = (ours.scheme, ours.netloc, ours.path) == (
        wanted.scheme,
        wanted.netloc,
        wanted.path,
    )
    return same_address and set(parse_qsl(wanted.query)) <= set(parse_qsl(ours.query))


def joined(service: Service) -> Service:
    """The service with its address's path moved into each key, the path fields unnamed."""
    address = urlsplit(service.url)
    base = address.path.rstrip("/")
    documents = [
        document.model_copy(update={"key": told(base, document.key)})
        for document in service.documents
    ]
    origin = f"{address.scheme}://{address.netloc}"
    return service.model_copy(update={"url": origin, "documents": documents})


def told(base: str, key: str) -> str:
    """GET /v2/books/{id} under /api becomes GET /api/v2/books/{}."""
    kind, _, rest = key.partition(" ")
    return f"{kind} {base}{unnamed(rest)}"


def unnamed(path: str) -> str:
    start, *fields = path.split("{")
    return start + "".join("{}" + field.partition("}")[2] for field in fields)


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


def dry_run_first(name: str, installs: list[Install]) -> bool:
    """Whether the service passed a dry run before the first real install that names it."""
    before = takewhile(lambda install: install.dry_run or name not in tried(install), installs)
    return name in names([install for install in before if install.dry_run])


def tried(install: Install) -> set[str]:
    return {one.name for one in install.outcomes}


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
