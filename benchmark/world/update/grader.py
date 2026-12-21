"""The update grader: what the agent's update wrote, held against the golden."""

# mandatory = the dry run first, each operation and its hitl
# optional  = the fields each operation takes
# part   = right / golden, for operations, hitl and fields;
#          calls = the dry runs that came first / (services + penalties)
# score  = right / (golden + penalties) over every mandatory mark of every service asked for
# penalties = each dry run over 3 a service, each update over 1 a service,
#             each service updated that the ask did not name; nothing else
# done   = a score of 1; the fields never fail a run
# the address and the sign-in are not graded: an update never writes them
# an operation is told by its key as written, with the names of the path fields left out
# what is written beyond the golden neither earns nor costs
# a run that installs in place of updating has no update, so it scores nothing

from dataclasses import dataclass
from itertools import takewhile

from pydantic import JsonValue
from world.install.grader import Event, Marks, Service, parsed, part, read_service, right, told

from vasishta.agent.tools.world.update import Outcome
from vasishta.world.services.update import UpdateCall


@dataclass(frozen=True)
class Grader:
    golden: list[Service]

    def grade(self, trace: list[Event], files: dict[str, bytes]) -> "Grade":
        updates = read_updates(trace)
        dry_runs = [update for update in updates if update.dry_run]
        real_runs = [update for update in updates if not update.dry_run]
        asked = [golden.name for golden in self.golden]
        made = [open_service(name, real_runs, files) for name in asked]
        passed = [dry_run_first(name, updates) for name in asked]
        pairs = [
            (keyed(golden), keyed(found)) for golden, found in zip(self.golden, made, strict=True)
        ]

        too_many = max(0, len(dry_runs) - 3 * len(asked)) + max(0, len(real_runs) - len(asked))
        unasked = len(names(real_runs) - set(asked))
        penalties = too_many + unasked

        calls = sum(passed) / (len(asked) + penalties)
        operations = part([(golden.operations, found.operations) for golden, found in pairs])
        hitl = part([(golden.hitl, found.hitl) for golden, found in pairs])
        fields = part([(golden.fields, found.fields) for golden, found in pairs])

        got = sum(passed) + sum(
            right(mandatory(golden), mandatory(found)) for golden, found in pairs
        )
        marks = sum(1 + len(mandatory(golden)) for golden, _ in pairs)
        score = got / (marks + penalties)
        return Grade(calls, operations, hitl, fields, score, done=score == 1)


@dataclass(frozen=True)
class Grade:
    calls: float
    operations: float
    hitl: float
    fields: float
    score: float
    done: bool


def mandatory(service: Service) -> Marks:
    """Each operation and its hitl; the dry run first is one more."""
    return {**service.operations, **service.hitl}


def keyed(service: Service) -> Service:
    """The service with the path fields of each key unnamed; its address plays no part."""
    documents = [one.model_copy(update={"key": told("", one.key)}) for one in service.documents]
    return service.model_copy(update={"documents": documents})


@dataclass(frozen=True)
class Update:
    call: dict[str, JsonValue]
    outcomes: list[Outcome]

    @property
    def dry_run(self) -> bool:
        return self.call.get("dry_run") is True


def read_updates(trace: list[Event]) -> list[Update]:
    results = {event.id: event.result for event in trace if event.kind == "tool_result"}
    return [
        Update(event.call, parsed(list[Outcome], results.get(event.id, ""), []))
        for event in trace
        if event.kind == "tool_call" and event.name == "update"
    ]


def dry_run_first(name: str, updates: list[Update]) -> bool:
    """Whether the service passed a dry run before its first real update, and was updated."""
    before = takewhile(lambda update: update.dry_run or name not in tried(update), updates)
    rehearsed = name in names([update for update in before if update.dry_run])
    return rehearsed and name in names([update for update in updates if not update.dry_run])


def tried(update: Update) -> set[str]:
    return {one.name for one in update.outcomes}


def names(updates: list[Update]) -> set[str]:
    """The services that passed a dry run, or were updated."""
    return {one.name for update in updates for one in update.outcomes if one.updated}


def open_service(name: str, updates: list[Update], files: dict[str, bytes]) -> Service:
    """The service as its last update wrote it; an empty one when it never was updated."""
    service = Service(name=name)
    for update in updates:
        if name in names([update]):
            call = UpdateCall.model_validate(update.call, extra="ignore")
            place = [one.name for one in update.outcomes].index(name)
            service = read_service(name, call.specs[place], call.tool, files)
    return service
