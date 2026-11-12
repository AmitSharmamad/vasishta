"""How alike two searches must be to count as one asked again, for the embedder in use.

The gate's real queries, each labelled by the operations its task needed. Two queries that need the
same operation should count as alike; two that do not should not. A cosine's scale belongs to its
model, so each embedder is measured for itself. Precision comes first: a wrong lift raises the wrong
document, while a missed one only leaves the ranking as it was, and a repeated task has several past
searches to match.
"""

import itertools
import json
import math
from typing import Any

from lab.config import RUNS, corpus_names

Json = Any
THRESHOLDS = (0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9)


def queries(records: list[dict[str, Json]]) -> dict[str, set[tuple[str, str]]]:
    """Each distinct first query of a chat, as the server embeds it, with the operations it needed."""
    from vasishta.world.services.search.query import Query

    names = corpus_names()
    found: dict[str, set[tuple[str, str]]] = {}
    for record in records:
        wanted = {tuple(op) for op in record["gold_operations"]}
        first = next((c for c in record["calls"] if c["tool"] == "search" and c["outcome"] is not None and isinstance(c["args"].get("query"), str)), None)
        if first is None:
            continue
        query = Query.of(first["args"]["query"], set() if first["args"].get("services") else names)
        if query.text and not query.literal:
            found.setdefault(query.text, set()).update(wanted)
    return found


def cosine(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b, strict=True)) / (math.hypot(*a) * math.hypot(*b))


def pairs(labels: dict[str, set[tuple[str, str]]], vectors: dict[str, list[float]]) -> list[tuple[float, bool]]:
    """Every two queries: how alike they are, and whether they needed an operation in common."""
    return [(cosine(vectors[a], vectors[b]), bool(labels[a] & labels[b])) for a, b in itertools.combinations(sorted(labels), 2)]


def table(found: list[tuple[float, bool]]) -> list[dict[str, Json]]:
    """Per threshold: of the pairs needing the same operation, how many it catches; of what it
    catches, how many truly need the same operation."""
    same = sum(1 for _, one in found if one)
    rows = []
    for threshold in THRESHOLDS:
        caught = [one for score, one in found if score >= threshold]
        rows.append({"threshold": threshold, "caught": sum(caught) / same if same else 0.0, "precise": sum(caught) / len(caught) if caught else 1.0, "pairs": len(caught)})
    return rows


def gate_records() -> list[dict[str, Json]]:
    lines = (RUNS / "runs.jsonl").read_text().splitlines()
    return [r for r in map(json.loads, filter(str.strip, lines)) if r.get("label") == "gate"]


async def measured(host: Any) -> list[dict[str, Json]]:
    """The table for this host's embedder. Calls it once for each query not already kept."""
    labels = queries(gate_records())
    texts = sorted(labels)
    vectors = dict(zip(texts, await host.embed(texts), strict=True))
    return table(pairs(labels, vectors))
