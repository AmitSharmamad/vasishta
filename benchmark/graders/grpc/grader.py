"""The grpc grader: the changing calls over what the task needs, and those that were refused."""

from pydantic import JsonValue
from shapes import Count, Record, Task, beyond

NAME = "grpc"
#: The status of a call the service took.
TAKEN = "OK"


def refused(result: JsonValue) -> bool:
    return isinstance(result, dict) and result.get("status") != TAKEN


def count(task: Task, record: Record) -> Count:
    """Extra alone: what the calls changed is counted by the changes grader."""
    return Count(right=0, golden=0, extra=beyond(task, record, NAME, refused))
