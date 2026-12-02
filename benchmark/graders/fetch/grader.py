"""The fetch grader: the golden documents read, against a document read again."""

from pydantic import JsonValue
from shapes import Count, Doc, Record, Task, lined

NAME = "fetch"


def read(call: dict[str, JsonValue]) -> list[Doc]:
    """The documents one fetch names, by the service and the keys it is called with."""
    keys = call.get("keys")
    service = str(call.get("service"))
    return [Doc(service=service, key=str(key)) for key in keys] if isinstance(keys, list) else []


def count(task: Task, record: Record) -> Count:
    """Right: documents of the golden fetch steps that were read. Extra: one read again."""
    golden = {doc for step in task.steps if step.tool == NAME for doc in read(step.call)}
    made = [doc for one in lined(record.events) if one.name == NAME for doc in read(one.call)]
    again = len(made) - len(set(made))
    return Count(right=len(golden & set(made)), golden=len(golden), extra=again)
