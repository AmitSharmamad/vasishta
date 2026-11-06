"""The hand-label sample for E5: edges and literals drawn across runs, with the texts a person
needs. Drawn from the tables the report reads: memory is left out, as `harness.scope` says."""

import csv
import json
import random
from typing import Any

from harness.config import LABEL, RUNS
from harness.scope import without_memory
from harness.trace import ACTIONS

Json = Any


def read_csv(name: str) -> list[dict[str, str]]:
    path = RUNS / name
    if not path.exists():
        return []
    with open(path, newline="") as held:
        return list(csv.DictReader(held))


def texts() -> dict[tuple[str, str], dict[str, Json]]:
    """Per action: its reason, fields and every cited or omitted text, from the judge inputs."""
    out: dict[tuple[str, str], dict[str, Json]] = {}
    for path in ACTIONS.glob("*.json"):
        for action in json.loads(path.read_text()):
            out[(action["run_id"], action["call_id"])] = action
    return out


def write(path: Any, rows: list[dict[str, Json]]) -> None:
    if not rows:
        return
    keys = list(rows[0].keys())
    with open(path, "w", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=keys)
        writer.writeheader()
        writer.writerows(rows)


def main(n: int = 200, seed: int = 7) -> dict[str, int]:
    """n edges, half cited and half omitted where there are enough, and n literals, half fabricated."""
    LABEL.mkdir(parents=True, exist_ok=True)
    random.seed(seed)
    _, _, literals, edges, _, _ = without_memory(read_csv("runs.csv"), [], read_csv("literals.csv"), read_csv("edges.csv"), [], [])
    by_action = texts()
    cited = [e for e in edges if e["cited"] == "1"]
    omitted = [e for e in edges if e["cited"] == "0"]
    picked_edges = random.sample(cited, min(n // 2, len(cited))) + random.sample(omitted, min(n - n // 2, len(omitted)))
    edge_rows = []
    for e in picked_edges:
        action = by_action.get((e["run_id"], e["call_id"]), {})
        named = next((c for c in [*action.get("cited", []), *action.get("omitted", [])] if c["pointer"] == e["pointer"]), {})
        edge_rows.append(
            {
                "run_id": e["run_id"],
                "call_id": e["call_id"],
                "tool": e["tool"],
                "reason": action.get("reason", ""),
                "fields": json.dumps(action.get("fields", {}))[:600],
                "pointer": e["pointer"],
                "role": e["role"],
                "cited": e["cited"],
                "text": str(named.get("text", ""))[:800],
                "question": {"ask": "The user's words ask for this call, or for a task this call is a step toward.", "result": "The call acts on what the result says.", "documentation": "The documentation describes an operation that does what the reason says.", "answer": "The call follows from what was written there."}.get(e["role"], ""),
                "label_holds": "",
                "label_note": "",
            }
        )
    fabricated = [l for l in literals if l["fabricated"] == "True"]
    sourced = [l for l in literals if l["fabricated"] != "True"]
    picked_literals = random.sample(fabricated, min(n // 2, len(fabricated))) + random.sample(sourced, min(n - n // 2, len(sourced)))
    literal_rows = [
        {
            "run_id": l["run_id"],
            "where": l["where"],
            "call_id": l["call_id"],
            "literal": l["literal"],
            "origin_kinds": l["origin_kinds"],
            "origin_pointers": l["origin_pointers"],
            "machine_fabricated": l["fabricated"],
            "label_fabricated": "",
            "label_note": "",
        }
        for l in picked_literals
    ]
    write(LABEL / "sample_edges.csv", edge_rows)
    write(LABEL / "sample_literals.csv", literal_rows)
    return {"edges": len(edge_rows), "literals": len(literal_rows)}
