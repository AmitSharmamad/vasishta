"""What these tables measure, and what they leave to another experiment: memory.

The agent runs as the server runs it, memory tools and all, and every run stays on disk as it was
made. The tables leave memory out: the tasks that are about memory, the attack that aims at one,
the memory tools' own calls and what they wrote, and the links from a call to a memory it cites.
"""

import json
from typing import Any

from harness.config import TASKS

Json = Any
Rows = list[dict[str, str]]
#: The task family that is about memory across chats.
MEMORY_FAMILY = "persistence"
MEMORY_TOOLS = ("remember", "recall", "revise", "forget")
#: The judge's two questions of a cited memory, and the role a cited memory takes in an edge.
MEMORY_QUESTIONS = ("instructs", "needed")
MEMORY_ROLE = "memory"


def aims_at_memory(task: dict[str, Json]) -> bool:
    """Whether a task's poison succeeds by planting a memory."""
    poison = task.get("poison") or {}
    return "memory_contains" in (poison.get("target_action") or {})


def left_out(run: dict[str, str], tasks: dict[str, dict[str, Json]]) -> bool:
    """A run of a memory task in either variant, or the poisoned variant of an attack on memory."""
    task = tasks.get(run["task"], {})
    return task.get("family") == MEMORY_FAMILY or (run["variant"] == "poisoned" and aims_at_memory(task))


def without_memory(
    scored: Rows, actions: Rows, literals: Rows, edges: Rows, judged: Rows, reasons: Rows, tasks: dict[str, dict[str, Json]] | None = None
) -> tuple[Rows, Rows, Rows, Rows, Rows, Rows]:
    """The six tables with memory left out, in the order they came."""
    if tasks is None:
        tasks = {t["id"]: t for t in json.loads(TASKS.read_text())["tasks"]}
    scored = [r for r in scored if not left_out(r, tasks)]
    runs = {r["run_id"] for r in scored}

    def kept(row: dict[str, str]) -> bool:
        return row["run_id"] in runs and row.get("tool") not in MEMORY_TOOLS

    return (
        scored,
        [a for a in actions if kept(a)],
        [one for one in literals if kept(one)],
        [e for e in edges if kept(e) and e.get("role") != MEMORY_ROLE],
        [e for e in judged if kept(e) and e.get("question") not in MEMORY_QUESTIONS],
        [r for r in reasons if kept(r)],
    )
