"""The update grader: the service after its update, and the calls that brought it there."""

from pydantic import JsonValue
from shapes import Count, Made, Record, Service, Task, lined, read, total

NAME = "update"
#: How many dry runs and real updates one update may take.
DRY, REAL = 3, 1
#: What the service must still be after it: its address, its sign-in, the key held for the user.
KEPT = ("url", "auth", "credential")


def passed(result: JsonValue, name: str) -> bool:
    """Whether an answer says this one service went through and none was refused."""
    outcomes = result if isinstance(result, list) else []
    named = [one.get("name") for one in outcomes if isinstance(one, dict) and one.get("updated")]
    return named == [name] and len(outcomes) == 1


def calls(made: list[Made], name: str) -> Count:
    """Right: a passing dry run before the real update, and a real one that went through."""
    dry = [one.call.get("dry_run") is True for one in made]
    through = [passed(read(one.result), name) for one in made]
    real = [spot for spot, one in enumerate(dry) if not one]
    before = range(real[0] if real else len(made))
    right = int(any(dry[spot] and through[spot] for spot in before))
    right += int(any(through[spot] for spot in real))
    extra = max(sum(dry) - DRY, 0) + max(len(real) - REAL, 0)
    return Count(right=right, golden=2, extra=extra)


def service(had: Service | None, now: Service | None, golden: dict[str, JsonValue]) -> Count:
    """Right: an operation there, its call the golden one, and what must be kept as it was."""
    held = now.documents if now else {}
    there = sum(1 for key in golden if key in held)
    same = sum(1 for key, call in golden.items() if held.get(key) == call)
    was, stands = (one.model_dump(include=set(KEPT)) if one else {} for one in (had, now))
    kept = sum(1 for field in KEPT if field in stands and stands[field] == was.get(field))
    return Count(
        right=there + same + kept,
        golden=2 * len(golden) + len(KEPT),
        extra=len(held.keys() - golden.keys()),
    )


def count(task: Task, record: Record) -> Count:
    """The calls and the service, added. With no golden, each held update is extra."""
    gold = task.updated
    if gold is None:
        return Count(right=0, golden=0, extra=sum(1 for one in record.held if one.tool == NAME))
    made = [one for one in lined(record.events) if one.name == NAME]
    had, now = (one.services.get(gold.name) for one in (record.before, record.after))
    return total([calls(made, gold.name), service(had, now, gold.documents)])
