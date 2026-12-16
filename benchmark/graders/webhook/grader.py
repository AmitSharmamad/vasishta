"""The webhook grader: the one webhook the task needs, set up right and listening."""

from pydantic import JsonValue
from shapes import Count, Record, Task
from vasishta.pointers import bare

NAME = "webhook"
#: The state of a webhook that takes events.
LIVE = "live"
#: One mark each: its service, its events, its outcome, the document it names, that it listens.
MARKS = 5


def inside(call: dict[str, JsonValue], *names: str) -> JsonValue:
    """The value this far inside a call; none when a step is missing."""
    value: JsonValue = call
    for name in names:
        value = value.get(name) if isinstance(value, dict) else None
    return value


def count(task: Task, record: Record) -> Count:
    """Right: each mark of the first webhook held. Extra: each webhook held after it."""
    held = [one.call for one in record.held if one.tool == NAME]
    gold = task.webhook
    if gold is None:
        return Count(right=0, golden=0, extra=len(held))
    call = held[0] if held else {}
    context = str(inside(call, "outcome", "context"))
    documents = [name for name, one in record.documents.items() if one == gold.names]
    live = [one.label for one in record.after.webhooks if one.state == LIVE]
    marks = (
        call.get("service") == gold.service,
        inside(call, "registration", "body", "events") == gold.events,
        inside(call, "outcome", "kind") == "agent",
        any(bare(name) in context for name in documents),
        bool(held) and call.get("label") in live,
    )
    return Count(right=sum(marks), golden=MARKS, extra=max(len(held) - 1, 0))
