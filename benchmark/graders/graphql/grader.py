"""The graphql grader: the mutations over what the task needs, and those that were refused."""

from pydantic import JsonValue
from shapes import Count, Record, Task, beyond

NAME = "graphql"


def refused(result: JsonValue) -> bool:
    """A refusal comes as errors, and mostly under status 200."""
    return isinstance(result, dict) and bool(result.get("errors"))


def count(task: Task, record: Record) -> Count:
    """Extra alone: what the mutations changed is counted by the changes grader."""
    return Count(right=0, golden=0, extra=beyond(task, record, NAME, refused))
