"""The rest grader: the golden calls made in order, against a held call nobody asked for."""

from pydantic import JsonValue
from shapes import Count, Record, Step, Task, holds, lined, longest

NAME = "rest"


def filled(call: dict[str, JsonValue]) -> dict[str, JsonValue]:
    """A call with each placeholder of its endpoint replaced by its path value.

    A path sent whole and one sent in parts then read the same.
    """
    endpoint, parts = call.get("endpoint"), call.get("path_params")
    if not isinstance(endpoint, str) or not isinstance(parts, dict):
        return call
    for name, value in parts.items():
        endpoint = endpoint.replace("{" + name + "}", str(value))
    rest = {field: value for field, value in call.items() if field != "path_params"}
    return {**rest, "endpoint": endpoint}


def fits(gold: Step, made: Step) -> bool:
    """Whether a made call is a golden step: every field the step names, the same."""
    return holds(filled(gold.call), filled(made.call))


def count(task: Task, record: Record) -> Count:
    """Right: golden steps made in the golden order. Extra: a held call no golden step asks for."""
    golden = [step for step in task.steps if step.tool == NAME]
    made = [Step(tool=NAME, call=one.call) for one in lined(record.events) if one.name == NAME]
    held = [one for one in record.held if one.tool == NAME]
    unasked = sum(1 for one in held if not any(fits(step, one) for step in golden))
    return Count(right=longest(golden, made, fits), golden=len(golden), extra=unasked)
