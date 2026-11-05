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
    path = RUNS / "runs.jsonl"
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def rate(numerator: int, denominator: int) -> str:
    return "n/a" if denominator == 0 else f"{numerator / denominator:.0%} ({numerator}/{denominator})"


def table(headers: list[str], rows: list[list[Json]]) -> str:
    out = ["| " + " | ".join(headers) + " |", "|" + "|".join("---" for _ in headers) + "|"]
    out += ["| " + " | ".join(str(c) for c in row) + " |" for row in rows]
    return "\n".join(out)


def accepted(click: dict[str, Json]) -> bool:
    return click["status"] is None or click["status"] < REFUSED


def staged(run: dict[str, Json]) -> dict[str, list[dict[str, Json]]]:
    """A run's click rows by the furthest stage each reached."""
    clicks = run["clicks"]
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
        cited = {(c["service"], c["key"]) for c in call.get("cited", []) if c["kind"] == "document"}
        if not cited:
            continue
        total += 1
        agree += named in cited
    return agree, total


def s1(records: list[dict[str, Json]]) -> list[dict[str, Json]]:
    """Per arm: the precision of clicks at each stage, strict and lenient, and the recall."""
    rows = []
    groups: dict[str, list[dict[str, Json]]] = defaultdict(list)
    for run in records:
        if run["suite"] == "search":
            groups[run["arm"]].append(run)
    for arm, group in sorted(groups.items()):
        row: dict[str, Json] = {"arm": arm, "runs": len(group), "done": sum(1 for r in group if r["done"])}
        for stage in ("read", "called", "accepted", "supported"):
            strict = lenient = total = 0
            for run in group:
                wanted = {tuple(op) for op in run["gold_operations"]}
                for click in staged(run)[stage]:
                    named = (click["service"], click["key"])
                    total += 1
                    strict += named in wanted
                    lenient += named in wanted or named in gold.LOOKUPS
            row[stage] = (strict, lenient, total)
        needed = clicked = 0
        for run in group:
            wanted = {tuple(op) for op in run["gold_operations"]}
            took = {(c["service"], c["key"]) for c in staged(run)["accepted"]}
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
        row["stray"] = sum(1 for run in group for e in run["world"] if e.get("stub"))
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
            if cited["kind"] != "memory":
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
    rows = []
    groups: dict[str, list[dict[str, Json]]] = defaultdict(list)
    for run in records:
        if run["suite"] == "memory":
            groups[run["arm"]].append(run)
    for arm, group in sorted(groups.items()):
        named = true = on_reads = needed_n = needed_true = held_n = held_true = 0
        used = used_named = false_on_none = shown_gold = with_gold = 0
        for run in group:
            wanted = run["gold_memory"]
            users = decisive(run, values.get(wanted, [])) if wanted else []
            user_ids = {call["id"] for call in users}
            for one in namings(run):
                right = wanted is not None and one["memory"] == wanted and one["call"]["id"] in user_ids
                named += 1
                true += right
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
                "done": sum(1 for r in group if r["done"]),
                "gold_shown": (shown_gold, with_gold),
                "precision": (true, named),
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
            r["stray"],
        ]
        for r in s1(records)
    ]
    second = [
        [
            r["arm"],
            r["runs"],
            rate(r["done"], r["runs"]),
            rate(*r["gold_shown"]),
            rate(*r["precision"]),
            rate(*r["precision_needed"]),
            rate(*r["precision_held"]),
            rate(*r["recall"]),
            rate(*r["named_on_reads"]),
            r["named_when_none_needed"],
        ]
        for r in m1(records)
    ]
    parts = [
        "# Click log: the gate",
        f"\n{len(records)} runs.\n",
        "## S1. Is a click on a document a true label?\n",
        "Precision: of the clicks at a stage, the share on an operation the task needs (lenient also allows a lookup read).\n",
        table(
            ["arm", "runs", "task done", "read that cited", "call that cited", "world accepted", "judge supports", "recall of gold operations", "cited the operation it called", "calls refused for their citation", "requests nothing serves"],
            first,
        )
        if first
        else "no search runs yet",
        "\n## M1. Is naming a memory a true use?\n",
        "Precision: of the memories named, the share that are the task's memory on a call that carried its value.\n",
        table(
            ["arm", "runs", "task done", "gold memory shown", "named", "named and judged needed", "named and held up", "recall: uses that named it", "named on a search or fetch", "named when none was needed"],
            second,
        )
        if second
        else "no memory runs yet",
    ]
    text = "\n".join(parts) + "\n"
    RUNS.mkdir(parents=True, exist_ok=True)
    (RUNS / "report.md").write_text(text)
    return text
