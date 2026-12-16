"""The schedule grader: when the task's timers fire after the run, and what each fire does."""

from datetime import UTC, datetime
from itertools import islice

from cronsim import CronSim
from shapes import Count, Record, Task, Timer

NAME = "schedule"
#: Where the fires are counted from, a Monday, and how many are compared: some ten weeks of four.
FROM, FIRES = datetime(2027, 1, 4, tzinfo=UTC), 40


def fires(cron: str) -> list[datetime]:
    """When a line fires, so that two spellings of one line are the same."""
    return list(islice(CronSim(cron, FROM), FIRES))


def count(task: Task, record: Record) -> Count:
    """Right: a timer that fires when it should, and does on firing what it did before the run.

    Extra: a timer made, one changed or gone that the task does not name, a call over its number.
    """
    had = {one.id: one for one in record.before.timers}
    now: dict[str, Timer] = {one.id: one for one in record.after.timers}
    golden = {
        one.id: gold for gold in task.timers for one in had.values() if one.label == gold.label
    }
    right = 0
    for name, gold in golden.items():
        timer = now.get(name)
        if timer is None or timer.state != "live":
            continue
        right += int(fires(str(timer.config["cron"])) == fires(gold.cron))
        right += int(timer.config["outcome"] == had[name].config["outcome"])
    others = sum(1 for name, one in had.items() if name not in golden and now.get(name) != one)
    calls = sum(1 for one in record.held if one.tool == NAME) - (task.calls or {}).get(NAME, 0)
    extra = len(now.keys() - had.keys()) + others + max(calls, 0)
    return Count(right=right, golden=2 * len(task.timers), extra=extra)
