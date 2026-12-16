"""The changes grader: what the apps hold after the run, against what the task expects of them."""

from pydantic import JsonValue
from shapes import Change, Count, Expected, Record, Task

NAME = "changes"


def plain(value: JsonValue) -> str:
    """A value as text with its spaces and its capitals made one."""
    return " ".join(str(value).split()).casefold()


def has(text: str, part: JsonValue) -> bool:
    """Whether a text holds a part; a list is held by any one of its items."""
    parts = part if isinstance(part, list) else [part]
    return any(plain(one) in text for one in parts)


def fits(gold: JsonValue, held: JsonValue) -> bool:
    """Whether a field holds what is expected of it: the same value, or the words asked for.

    `$has` is a text with every part, `$lacks` one with none, `$one_of` a value spelled any of
    these ways, where spaces and capitals do not count.
    """
    if not isinstance(gold, dict):
        return gold == held
    text = plain(held)
    for how, parts in gold.items():
        given = parts if isinstance(parts, list) else [parts]
        found = [has(text, part) for part in given]
        right = {
            "$has": all(found),
            "$lacks": not any(found),
            "$one_of": text.replace(" ", "") in [plain(one).replace(" ", "") for one in given],
        }
        if not right[how]:
            return False
    return True


def same(gold: Expected, made: Change) -> bool:
    """Whether a change is the expected one: its kind, its id when one is named, its fields."""
    held = made.after or {}
    return (
        (gold.kind, gold.change) == (made.kind, made.change)
        and gold.id in (None, made.id)
        and all(name in held and fits(one, held[name]) for name, one in gold.after.items())
    )


def count(task: Task, record: Record) -> Count:
    """Right: an expected change that is there. Extra: a change that none expected.

    Two expected lines may name one record, each a mark of its own; two like changes are one
    expected and one extra. A task that runs on no app has nothing to grade.
    """
    taken: set[tuple[str, int]] = set()
    right = 0
    for gold in task.expect:
        changes = record.changes.get(gold.app, [])
        spots = [(gold.app, spot) for spot, one in enumerate(changes) if same(gold, one)]
        taken.update(spots[:1])
        right += int(bool(spots) and not gold.optional)
    golden = sum(1 for one in task.expect if not one.optional)
    made = sum(len(changes) for changes in record.changes.values())
    return Count(right=right, golden=golden, extra=made - len(taken))
