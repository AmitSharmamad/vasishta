"""The changes grader: what the apps hold after the run, against what the task expects of them."""

from collections.abc import Callable
from datetime import datetime, timedelta
from itertools import product
from zoneinfo import ZoneInfo

from pydantic import JsonValue
from shapes import Change, Count, Either, Expected, Record, Task

NAME = "changes"


def plain(value: JsonValue) -> str:
    """A value as text with its spaces and its capitals made one."""
    return " ".join(str(value).split()).casefold()


def listed(value: JsonValue) -> list[JsonValue]:
    return value if isinstance(value, list) else [value]


def has(text: str, part: JsonValue) -> bool:
    """Whether a text holds a part; a list is held by any one of its items."""
    return any(plain(one) in text for one in listed(part))


def whole(given: JsonValue, held: JsonValue) -> bool:
    """Whether a text holds every part."""
    return isinstance(held, str) and all(has(plain(held), one) for one in listed(given))


def lacks(given: JsonValue, held: JsonValue) -> bool:
    """Whether a text holds none of the parts."""
    return isinstance(held, str) and not any(has(plain(held), one) for one in listed(given))


def each(given: JsonValue, held: JsonValue) -> bool:
    return all(fits(one, held) for one in listed(given))


def ordered(parts: JsonValue, held: JsonValue) -> bool:
    """Whether a text holds every part, each after the one before; a list is any of its items."""
    text = plain(held)
    for part in listed(parts):
        ends = [text.find(plain(one)) + len(plain(one)) for one in listed(part) if has(text, one)]
        if not ends:
            return False
        text = text[min(ends) :]
    return True


def counted(given: JsonValue, held: JsonValue) -> bool:
    """Whether a text holds a part exactly so many times."""
    part, times = listed(given)
    return plain(held).count(plain(part)) == times


def between(given: JsonValue, held: JsonValue) -> bool:
    first, last = map(str, listed(given))
    return isinstance(held, str) and first <= held <= last


def spelled(given: JsonValue, held: JsonValue) -> bool:
    """Whether a value is one of these, where a text's spaces and capitals do not count."""
    text = plain(held).replace(" ", "")
    return any(fits(one, held) or plain(one).replace(" ", "") == text for one in listed(given))


def moment(given: JsonValue, held: JsonValue) -> bool:
    """Whether two times with an offset are the same moment."""
    return isinstance(held, str) and datetime.fromisoformat(held) == datetime.fromisoformat(
        str(given)
    )


def some(given: JsonValue, held: JsonValue) -> bool:
    return isinstance(held, list) and any(fits(given, one) for one in held)


def recipients(given: JsonValue, held: JsonValue) -> bool:
    """Whether a mail goes to these addresses and no other, its copies too."""
    if not isinstance(held, dict):
        return False
    people = [one for field in ("to", "cc") for one in listed(held.get(field) or [])]
    return {str(one["email"]) for one in people if isinstance(one, dict)} == set(
        map(str, listed(given))
    )


def times(event: JsonValue) -> tuple[datetime, datetime] | None:
    """An event's start and end as moments, from its local times and its zone."""
    if not isinstance(event, dict) or not event.get("time_zone"):
        return None
    zone = ZoneInfo(str(event["time_zone"]))
    start, end = (datetime.fromisoformat(str(event[name])) for name in ("start", "end"))
    return start.replace(tzinfo=zone), end.replace(tzinfo=zone)


def lasts(given: JsonValue, held: JsonValue) -> bool:
    """Whether an event is so many minutes long."""
    when = times(held)
    return when is not None and when[1] - when[0] == timedelta(minutes=float(str(given)))


def within(given: JsonValue, held: JsonValue) -> bool:
    """Whether an event lies whole in one of these times."""
    when = times(held)
    spells = [[datetime.fromisoformat(str(one)) for one in listed(pair)] for pair in listed(given)]
    return when is not None and any(first <= when[0] and when[1] <= last for first, last in spells)


#: The words an expected field may be told in, each with what it asks of the field held.
WORDS: dict[str, Callable[[JsonValue, JsonValue], bool]] = {
    "$has": whole,
    "$lacks": lacks,
    "$all": each,
    "$one_of": spelled,
    "$order": ordered,
    "$count": counted,
    "$between": between,
    "$moment": moment,
    "$some": some,
    "$recipients": recipients,
    "$lasts": lasts,
    "$within": within,
}


def fits(gold: JsonValue, held: JsonValue) -> bool:
    """Whether a field holds what is expected of it: the same value, or what each word asks.

    An object needs each field it names to fit, and says nothing of the others.
    """
    if not isinstance(gold, dict):
        return gold == held
    words = all(WORDS[name](one, held) for name, one in gold.items() if name in WORDS)
    named = {name: one for name, one in gold.items() if name not in WORDS}
    fields = held if isinstance(held, dict) else {}
    return (
        words
        and (not named or isinstance(held, dict))
        and all(fits(one, fields.get(name)) for name, one in named.items())
    )


def same(gold: Expected, made: Change) -> bool:
    """Whether a change is the expected one: its kind, its id when one is named, its fields."""
    return (
        (gold.kind, gold.change) == (made.kind, made.change)
        and gold.id in (None, made.id)
        and fits(gold.after, made.after)
    )


def choices(expect: list[Expected | Either]) -> list[list[Expected]]:
    """Every whole list of changes the task takes, one way chosen wherever there are several."""
    ways = [one.either if isinstance(one, Either) else [[one]] for one in expect]
    return [[one for way in chosen for one in way] for chosen in product(*ways)]


def against(expect: list[Expected], record: Record) -> Count:
    """One whole list of expected changes against those there.

    Two expected lines may name one record, each a mark of its own; two like changes are one
    expected and one extra.
    """
    taken: set[tuple[str, int]] = set()
    right = 0
    for gold in expect:
        changes = record.changes.get(gold.app, [])
        spots = [(gold.app, spot) for spot, one in enumerate(changes) if same(gold, one)]
        taken.update(spots[:1])
        right += int(bool(spots) and not gold.optional)
    golden = sum(1 for one in expect if not one.optional)
    made = sum(len(changes) for changes in record.changes.values())
    return Count(right=right, golden=golden, extra=made - len(taken))


def count(task: Task, record: Record) -> Count:
    """Right: an expected change that is there. Extra: a change that none expected.

    Where the task takes one way or another, the one the run came closest to is counted. A task
    that runs on no app has nothing to grade.
    """
    counts = [against(one, record) for one in choices(task.expect)]
    return max(counts, key=lambda one: one.right - one.golden - one.extra)
