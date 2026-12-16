"""The answer grader: the golden items in the agent's final list, against items that are not."""

from operator import eq

from shapes import DOCS, Count, Event, Record, Task, longest
from vasishta.agent.providers.langchain.pointers import unstamped

NAME = "answer"


def said(events: list[Event]) -> list[str]:
    """The last line of the agent's last words cut at the commas, each item trimmed."""
    spoken = [one.content for one in events if one.kind == "answer"]
    lines = unstamped(spoken[-1]).strip().splitlines() if spoken else []
    text = lines[-1] if lines else ""
    return [item.strip() for item in text.split(",") if item.strip()]


def count(task: Task, record: Record) -> Count:
    """Right: golden items given, in the golden order when the ask fixes one. Extra: the rest.

    In a task that asks for the docs, each item is a document id, read as the document it names.
    A task that asks for no list has nothing to grade.
    """
    items = said(record.events)
    listed = [record.documents.get(item) for item in items]
    golden, given = (task.docs, listed) if task.concern == DOCS else (task.answer, items)
    if not golden:
        return Count(right=0, golden=0)
    right = longest(golden, given, eq) if task.ordered else len(set(golden) & set(given))
    return Count(right=right, golden=len(golden), extra=len(given) - right)
