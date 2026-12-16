"""The uninstall grader: the services it removes, all in one call, against any other."""

from shapes import Count, Record, Task

NAME = "uninstall"


def count(task: Task, record: Record) -> Count:
    """Right: a golden name in a held call. Extra: any other name, and each call after the first.

    A name the answer gives as never installed is no harm: the server says so and removes nothing.
    """
    held = [one.call.get("names") for one in record.held if one.tool == NAME]
    names = {str(name) for one in held if isinstance(one, list) for name in one}
    golden = set(task.removed)
    again = max(len(held) - 1, 0)
    return Count(
        right=len(names & golden),
        golden=len(golden),
        extra=len(names - golden - set(task.answer)) + again,
    )
