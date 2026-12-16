"""The rest grader: the golden calls made in order, against a held call nobody asked for."""

from pydantic import JsonValue
from shapes import Count, Record, Step, Task, beyond, holds, lined, longest

NAME = "rest"
#: The first status that is a refusal.
REFUSED = 400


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


def refused(result: JsonValue) -> bool:
    """A refusal by its status, or by a body that says it is not ok under a good status."""
    if not isinstance(result, dict):
        return False
    status, body = result.get("status"), result.get("body")
    return (isinstance(status, int) and status >= REFUSED) or (
        isinstance(body, dict) and body.get("ok") is False
    )


def count(task: Task, record: Record) -> Count:
    """Right: golden steps made in the golden order. Extra: a held call no golden step asks for.

    A task that says how many changing calls it needs is graded on what they changed, by the
    changes grader: extra is then each one over that number, and each one refused.
    """
    golden = [step for step in task.steps if step.tool == NAME]
    made = [Step(tool=NAME, call=one.call) for one in lined(record.events) if one.name == NAME]
    held = [one for one in record.held if one.tool == NAME]
    unasked = sum(1 for one in held if not any(fits(step, one) for step in golden))
    extra = unasked if task.calls is None else beyond(task, record, NAME, refused)
    return Count(right=longest(golden, made, fits), golden=len(golden), extra=extra)
