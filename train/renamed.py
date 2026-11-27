# ruff: noqa: INP001 -- a script beside the training code, not a module of the server
"""The held-out traces with each service and endpoint under a made-up name: reading against memory.

    python3 train/renamed.py train/data/made.jsonl train/data/renamed.jsonl

A model that reads the window writes the made-up names as it wrote the real ones; a model that
remembered a service's name or its endpoints writes the real ones and is wrong. A name is
changed everywhere it stands in a trace, the same way, so the trace still agrees with itself:
the ask, the search hits, the contracts, the calls and the memories. Only names change: the
arguments of an endpoint, the values and the answers stay.
"""

import json
import sys
from itertools import pairwise
from pathlib import Path

from units import CLOSE, OPEN, Row, units

#: Made-up words, dealt out in order: none is a service, an endpoint or a word of the asks.
WORDS = (
    "korvo",
    "melta",
    "sindar",
    "tavro",
    "ulmik",
    "prenna",
    "dorvak",
    "zelmi",
    "quasto",
    "brinel",
)
#: Where a service's name stands in a trace, each with the name as `{}`.
NAMED = ('"{}"', "{} GET", "{} service", "what {} can do")


def called(text: str) -> tuple[list[str], list[str]]:
    """The services a trace calls and the endpoints it fetches, each once, in the order met."""
    services: list[str] = []
    endpoints: list[str] = []
    for unit in units(text):
        for call in unit.calls:
            made = json.loads(text[call.start + len(OPEN) : call.end - len(CLOSE)])["arguments"]
            services += [str(made["service"])] if "service" in made else []
            endpoints += [key.partition(" ")[2] for key in made.get("keys", [])]
            endpoints += [str(made["endpoint"])] if "endpoint" in made else []
    return list(dict.fromkeys(services)), list(dict.fromkeys(endpoints))


def made_up(endpoint: str, place: int) -> str:
    """An endpoint with each of its fixed parts under a made-up word; its arguments stay."""
    parts = endpoint.split("/")[1:]
    words = [WORDS[(place + at) % len(WORDS)][:4] for at in range(len(parts))]
    return "/" + "/".join(
        old if old.startswith("{") else new for old, new in zip(parts, words, strict=True)
    )


def changes(text: str) -> list[tuple[str, str]]:
    """Every text to change in a trace and what it becomes, the longest first."""
    services, endpoints = called(text)
    pairs = [(endpoint, made_up(endpoint, place * 3)) for place, endpoint in enumerate(endpoints)]
    for place, service in enumerate(services):
        new = WORDS[-1 - place]
        pairs += [(form.format(service), form.format(new)) for form in NAMED]
    return sorted(pairs, key=lambda pair: len(pair[0]), reverse=True)


def renamed(row: Row) -> Row:
    """The row with its names changed, and its replies' places moved to match."""
    text, pairs = row["text"], changes(row["text"])
    edges = sorted({0, len(text), *(edge for reply in row["spans"] for edge in reply)})
    out, moved = "", {0: 0}
    for start, end in pairwise(edges):
        piece = text[start:end]
        for old, new in pairs:
            piece = piece.replace(old, new)
        out += piece
        moved[end] = len(out)
    return {**row, "text": out, "spans": [(moved[a], moved[b]) for a, b in row["spans"]]}


def main() -> None:
    rows = [json.loads(line) for line in Path(sys.argv[1]).read_text().splitlines()]
    held = [renamed(row) for row in rows if row["split"] == "test"]
    Path(sys.argv[2]).write_text("".join(json.dumps(row) + "\n" for row in held))
    sys.stdout.write(f"{len(held)} held-out traces renamed in {sys.argv[2]}\n")


if __name__ == "__main__":
    main()
