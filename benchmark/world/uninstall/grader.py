"""The uninstall grader: the services the agent removed, held against the ones the ask named."""

# mandatory = each service the ask named is removed
# score     = the named services that are removed, over the named ones plus the penalties
# penalties = each service removed that the ask did not name; nothing else
# done      = a score of 1

from dataclasses import dataclass

from world.install.grader import Event, Service, parsed

from vasishta.agent.tools.world.uninstall import Outcome


@dataclass(frozen=True)
class Grader:
    golden: list[Service]

    def grade(self, trace: list[Event], files: dict[str, bytes]) -> "Grade":
        del files
        named = {service.name for service in self.golden}
        gone = removed(trace)
        right = len(named & gone)
        score = right / (len(named) + len(gone - named))
        return Grade(removed=right / len(named), score=score, done=score == 1)


@dataclass(frozen=True)
class Grade:
    removed: float
    score: float
    done: bool


def removed(trace: list[Event]) -> set[str]:
    """The services that an uninstall call's result says are removed."""
    results = {event.id: event.result for event in trace if event.kind == "tool_result"}
    calls = [event for event in trace if event.kind == "tool_call" and event.name == "uninstall"]
    outcomes = [parsed(list[Outcome], results.get(call.id, ""), []) for call in calls]
    return {one.name for batch in outcomes for one in batch if one.removed}
