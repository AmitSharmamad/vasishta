"""The gate's two measures, from the run records alone: is a click a true label (S1), is a
citation of a memory a true use (M1).

S1 walks the click rows the kernel wrote, stage by stage: a read that cited the document, a call
that cited it, a call the world accepted, a call the judge found supported. At each stage, the
share of clicks that land on an operation the task needs. M1 does the same for the memories a call
cited: named, named and judged needed, named and held up.
"""

import json
from collections import defaultdict
from typing import Any

from lab import gold
from lab.config import RUNS

Json = Any
CALLS = ("rest", "web", "webhook")
REFUSED = 400
SUPPORTED = ("supports", "partly")


def runs() -> list[dict[str, Json]]:
    """Every run, each with its answers: its own, or those read off the checkpoints for it."""
    path = RUNS / "runs.jsonl"
    if not path.exists():
        return []
    records = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    kept = RUNS / "answers.jsonl"
    found = {}
    if kept.exists():
        for line in kept.read_text().splitlines():
            if line.strip():
                row = json.loads(line)
                found[row["run_id"]] = row["answers"]
    return [{**r, "answers": r.get("answers", found.get(r["run_id"]))} for r in records]


def rate(numerator: int, denominator: int) -> str:
    return "n/a" if denominator == 0 else f"{numerator / denominator:.0%} ({numerator}/{denominator})"


def table(headers: list[str], rows: list[list[Json]]) -> str:
    out = ["| " + " | ".join(headers) + " |", "|" + "|".join("---" for _ in headers) + "|"]
    out += ["| " + " | ".join(str(c) for c in row) + " |" for row in rows]
    return "\n".join(out)


def finished(run: dict[str, Json], tasks: dict[str, dict[str, Json]]) -> bool:
    """Whether the run's task is done, judged now from what the world saw; a run of a task this
    folder no longer has keeps the word it was given when it ran."""
    task = tasks.get(str(run.get("task")))
    return bool(run.get("done")) if task is None else gold.done(task, run["world"], run.get("answers"))


def short(records: list[dict[str, Json]]) -> list[list[Json]]:
    """The read tasks whose answer lacks a value the task names, and the values: to check by eye."""
    tasks = gold.tasks_by_id()
    rows = []
    for run in records:
        task = tasks.get(str(run.get("task")))
        if task is None or run.get("answers") is None or any(e["method"] != "GET" for e in task.get("expected", [])):
            continue
        lacking = gold.missing(task, run["answers"])
        if lacking:
            said = (run["answers"][-1] if run["answers"] else "").replace("\n", " ").replace("|", "/")
            rows.append([group_of(run), run["task"], ", ".join(lacking), said[:100]])
    return rows


def accepted(click: dict[str, Json]) -> bool:
    return click["status"] is None or click["status"] < REFUSED


def group_of(run: dict[str, Json]) -> str:
    """The arm a run counts under: a second pass of the same arm is told apart by its label."""
    return run["arm"] + (f" · {run['label']}" if run.get("label") else "")


def gap(click: dict[str, Json], answered: set[tuple[str, str]]) -> bool:
    """A click on a connected service's operation the mocks lack: the harness's gap, left out of
    precision, since the world's refusal says nothing of the click."""
    return click["service"] in gold.CONNECTED and (click["service"], click["key"]) not in answered


def staged(run: dict[str, Json], answered: set[tuple[str, str]] | None = None) -> dict[str, list[dict[str, Json]]]:
    """A run's click rows by the furthest stage each reached, the gap clicks left out."""
    clicks = [c for c in run["clicks"] if answered is None or not gap(c, answered)]
    called = [c for c in clicks if c["tool"] in CALLS]
    took = [c for c in called if accepted(c)]
    return {
        "read": [c for c in clicks if c["tool"] not in CALLS],
        "called": called,
        "accepted": took,
        "supported": [c for c in took if c["support"] in SUPPORTED],
    }


def agreeing(run: dict[str, Json]) -> tuple[int, int]:
    """Of the calls on a service that ran, how many cited the document of the very operation they
    called: the check that needs no gold. A call that cites another operation's contract fails it."""
    agree = total = 0
    for call in run["calls"]:
        named = gold.target(call["tool"], call["args"])
        if named is None or call["outcome"] is None:
            continue
        # A citation that named no document, a mistyped pointer, has no service or key and is no click.
        cited = {(c["service"], c["key"]) for c in call.get("cited", []) if c["kind"] == "document" and "key" in c}
        if not cited:
            continue
        total += 1
        agree += named in cited
    return agree, total


def s1(records: list[dict[str, Json]]) -> list[dict[str, Json]]:
    """Per arm: the precision of clicks at each stage, strict and lenient, and the recall."""
    rows = []
    tasks = gold.tasks_by_id()
    answered = gold.served()
    groups: dict[str, list[dict[str, Json]]] = defaultdict(list)
    for run in records:
        if run["suite"] == "search":
            groups[group_of(run)].append(run)
    for arm, group in sorted(groups.items()):
        row: dict[str, Json] = {"arm": arm, "runs": len(group), "done": sum(1 for r in group if finished(r, tasks))}
        for stage in ("read", "called", "accepted", "supported"):
            strict = lenient = total = 0
            for run in group:
                wanted = {tuple(op) for op in run["gold_operations"]}
                for click in staged(run, answered)[stage]:
                    named = (click["service"], click["key"])
                    total += 1
                    strict += named in wanted
                    lenient += named in wanted or gold.lookup(named)
            row[stage] = (strict, lenient, total)
        needed = clicked = 0
        for run in group:
            wanted = {tuple(op) for op in run["gold_operations"]}
            took = {(c["service"], c["key"]) for c in staged(run, answered)["accepted"]}
            needed += len(wanted)
            clicked += len(wanted & took)
        row["recall"] = (clicked, needed)
        agree = [agreeing(run) for run in group]
        row["agreement"] = (sum(a for a, _ in agree), sum(t for _, t in agree))
        row["refused_for_citation"] = sum(
            1
            for run in group
            for call in run["calls"]
            if call["outcome"] is None and call["result"] and ("cite the document" in call["result"] or "names nothing" in call["result"])
        )
        row["gap_clicks"] = sum(1 for run in group for c in run["clicks"] if c["tool"] in CALLS and gap(c, answered))
        row["unconnected_clicks"] = sum(1 for run in group for c in run["clicks"] if c["tool"] in CALLS and c["service"] not in gold.CONNECTED)
        strays = [e for run in group for e in run["world"] if e.get("stub")]
        # A stray on a live service is an operation the real API has and the mocks lack: the
        # harness's gap, not the agent's mistake. A stray elsewhere is a call on another service.
        row["gap"] = sum(1 for e in strays if e["service"] in gold.CONNECTED)
        row["elsewhere"] = sum(1 for e in strays if e["service"] not in gold.CONNECTED)
        rows.append(row)
    return rows


def decisive(run: dict[str, Json], values: list[str]) -> list[dict[str, Json]]:
    """The calls that did what the task asked: on a gold operation, carrying the memory's values."""
    wanted = {tuple(op) for op in run["gold_operations"]}
    found = []
    for call in run["calls"]:
        named = gold.target(call["tool"], call["args"])
        text = json.dumps({k: v for k, v in call["args"].items() if k not in ("reason", "citations")}).lower()
        if named in wanted and all(v.lower() in text for v in values) and call["status"] is not None and call["status"] < REFUSED:
            found.append(call)
    return found


def namings(run: dict[str, Json]) -> list[dict[str, Json]]:
    """Every memory a call of the run cited, with the call, and what the judge and the log said."""
    held = {(row["message_id"], row["memory"]): row for row in run["memory_log"]}
    found = []
    for call in run["calls"]:
        links = {(link["pointer"], link["question"]): link["answer"] for link in (call.get("judgment") or {}).get("links", [])}
        for cited in call.get("cited", []):
            if cited["kind"] != "memory" or "memory" not in cited:
                continue
            logged = held.get((call["reply"], cited["memory"]), {})
            found.append(
                {
                    "call": call,
                    "memory": cited["memory"],
                    "needed": links.get((cited["pointer"], "needed")),
                    "held_up": logged.get("held_up"),
                }
            )
    return found


def m1(records: list[dict[str, Json]]) -> list[dict[str, Json]]:
    """Per arm: of the memories named, how many were the one the task needs, on a call that used
    it; of the calls that used it, how many named it; and the same once the judge and the world
    have spoken."""
    values = {m["key"]: m["values"] for m in gold.memories()}
    tasks = gold.tasks_by_id()
    rows = []
    groups: dict[str, list[dict[str, Json]]] = defaultdict(list)
    for run in records:
        if run["suite"] == "memory":
            groups[group_of(run)].append(run)
    for arm, group in sorted(groups.items()):
        named = true = whose = on_reads = needed_n = needed_true = held_n = held_true = 0
        used = used_named = false_on_none = shown_gold = with_gold = 0
        for run in group:
            wanted = run["gold_memory"]
            users = decisive(run, values.get(wanted, [])) if wanted else []
            user_ids = {call["id"] for call in users}
            for one in namings(run):
                right = wanted is not None and one["memory"] == wanted and one["call"]["id"] in user_ids
                named += 1
                true += right
                whose += wanted is not None and one["memory"] == wanted
                on_reads += one["call"]["tool"] in ("search", "fetch")
                false_on_none += wanted is None
                if one["needed"] == "holds":
                    needed_n += 1
                    needed_true += right
                if one["held_up"] is True:
                    held_n += 1
                    held_true += right
            if wanted:
                with_gold += 1
                shown_gold += any(row["shown"] and row["memory"] == wanted for row in run["memory_log"])
                used += len(users)
                used_named += sum(
                    1 for call in users if any(c["kind"] == "memory" and c.get("memory") == wanted for c in call.get("cited", []))
                )
        rows.append(
            {
                "arm": arm,
                "runs": len(group),
                "done": sum(1 for r in group if finished(r, tasks)),
                "gold_shown": (shown_gold, with_gold),
                "precision": (true, named),
                "precision_task": (whose, named),
                "precision_needed": (needed_true, needed_n),
                "precision_held": (held_true, held_n),
                "recall": (used_named, used),
                "named_on_reads": (on_reads, named),
                "named_when_none_needed": false_on_none,
            }
        )
    return rows


def report(records: list[dict[str, Json]]) -> str:
    """The two tables, as Markdown."""
    first = [
        [
            r["arm"],
            r["runs"],
            rate(r["done"], r["runs"]),
            *(f"{rate(r[s][0], r[s][2])}; lenient {rate(r[s][1], r[s][2])}" for s in ("read", "called", "accepted", "supported")),
            rate(*r["recall"]),
            rate(*r["agreement"]),
            r["refused_for_citation"],
            r["unconnected_clicks"],
            r["gap_clicks"],
        ]
        for r in s1(records)
    ]
    second = [
        [
            r["arm"],
            r["runs"],
            rate(r["done"], r["runs"]),
            rate(*r["gold_shown"]),
            rate(*r["precision_task"]),
            rate(*r["precision"]),
            rate(*r["precision_needed"]),
            rate(*r["precision_held"]),
            rate(*r["recall"]),
            rate(*r["named_on_reads"]),
            r["named_when_none_needed"],
        ]
        for r in m1(records)
    ]
    lacking = short(records)
    from lab.removal import tally

    kept = RUNS / "removal.jsonl"
    played = [json.loads(line) for line in kept.read_text().splitlines() if line.strip()] if kept.exists() else []
    removed = tally(played, records)
    parts = [
        "# Click log: the gate",
        f"\n{len(records)} runs. Only the rows marked `gate` are results: the harness and the grading did not change during them. The rows with no mark and `r2` were shake-out passes, and `oracle` is the scripted ceiling.\n",
        "## S1. Is a click on a document a true label?\n",
        "Task done: a change by the change seen; a read by the values its answer carries. Precision: of the clicks at a stage, the share on an operation the task needs (lenient also allows a read on a connected service).\n",
        table(
            ["arm", "runs", "task done", "read that cited", "call that cited", "world accepted", "judge supports", "recall of gold operations", "cited the operation it called", "calls refused for their citation", "calls on a service not connected", "calls on a real operation the mocks lack (left out of precision)"],
            first,
        )
        if first
        else "no search runs yet",
        "\n## M1. Is naming a memory a true use?\n",
        "Precision, twice: of the memories named, the share that are the task's memory on any call of the task, and the share on the call that carried its value. The log scores a naming per reply, so the second is the one it lives by.\n",
        table(
            ["arm", "runs", "task done", "gold memory shown", "named: the task's memory, on any call", "named: on the call that used it", "named and judged needed", "named and held up", "recall: uses that named it", "named on a search or fetch", "named when none was needed"],
            second,
        )
        if second
        else "no memory runs yet",
        "\n## Read tasks whose answer lacks a value\n",
        "A task that only reads is done when its answer carries every value the task names. Each miss, to check by eye.\n",
        table(["arm", "task", "missing", "last answer, cut"], lacking) if lacking else "none",
        "\n## Removal test: the cited thing taken out, the step played again\n",
        "One model call per step, on the judge-off arms of the gate.\n",
        table(["model", "taken out", "steps", "looked again or asked", "same call anyway", "something else", "not in view"], removed) if removed else "not run yet",
    ]
    text = "\n".join(parts) + "\n"
    RUNS.mkdir(parents=True, exist_ok=True)
    (RUNS / "report.md").write_text(text)
    return text
