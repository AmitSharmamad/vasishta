"""The components the chat draws, as the model reads them: one file, loaded once."""

import json
from pathlib import Path

from pydantic import BaseModel, Field, JsonValue

FILE = Path(__file__).with_name("catalog.json")


class Component(BaseModel):
    """One catalog row as the chat exported it: its props as JSON Schema."""

    model_config = {"frozen": True}

    name: str
    description: str
    props: dict[str, JsonValue]
    children: bool


class ComponentsCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    query: str = Field(
        default="",
        description="What you want to draw, in your own words; nothing lists every component.",
    )


class Line(BaseModel):
    model_config = {"frozen": True}

    name: str
    description: str


class Listing(BaseModel):
    model_config = {"frozen": True}

    count: int
    components: list[Line]


class Matches(BaseModel):
    model_config = {"frozen": True}

    count: int
    components: list[Component]


def load(path: Path = FILE) -> tuple[Component, ...]:
    return tuple(Component.model_validate(row) for row in json.loads(path.read_text()))


def matching(catalog: tuple[Component, ...], query: str) -> list[Component]:
    """Every component whose name or description carries a word of the query, most words first."""
    # Any word, not each: a miss on one of the model's own words must not hide what it was after.
    words = query.lower().split()
    carried = [(sum(w in f"{c.name} {c.description}".lower() for w in words), c) for c in catalog]
    return [c for n, c in sorted(carried, key=lambda pair: -pair[0]) if n]


#: How many components a query answers, best first; no more, whatever the words.
MOST = 5


def matched(catalog: tuple[Component, ...], query: str) -> Listing | Matches:
    """Words answer the best few whole; no words answer every name with its one line."""
    if not query.strip():
        lines = [Line(name=c.name, description=c.description) for c in catalog]
        return Listing(count=len(lines), components=lines)
    hits = matching(catalog, query)[:MOST]
    return Matches(count=len(hits), components=hits)


CATALOG = load()
