"""The catalog as the model reads it: the shipped file loads, words match, nothing lists."""

import json
from pathlib import Path

from vasishta.presentation.catalog import (
    CATALOG,
    FILE,
    Component,
    Listing,
    Matches,
    load,
    matched,
    matching,
)

ROWS = (
    Component(
        name="Table",
        description="Data table. columns: header labels. rows: cell strings.",
        props={"type": "object", "properties": {"columns": {"type": "array"}}},
        children=False,
    ),
    Component(
        name="Card",
        description="Container card for content sections.",
        props={"type": "object", "properties": {"title": {"type": "string"}}},
        children=True,
    ),
    Component(
        name="BarGraph",
        description="Vertical bar chart: one series as [{label, value}].",
        props={"type": "object"},
        children=False,
    ),
)


def test_the_shipped_file_loads_as_the_chat_exported_it() -> None:
    rows = json.loads(FILE.read_text())
    assert [c.name for c in CATALOG] == [row["name"] for row in rows]
    assert {"Table", "Card", "YouTube", "Pdf", "Video", "BarGraph"} <= {c.name for c in CATALOG}
    assert all(c.props["type"] == "object" for c in CATALOG)
    assert {c.name for c in CATALOG if c.children} == {
        "Card",
        "Stack",
        "Grid",
        "Tabs",
        "Collapsible",
    }


def test_load_reads_any_file_of_rows(folder: Path) -> None:
    path = folder / "catalog.json"
    path.write_text(json.dumps([row.model_dump() for row in ROWS]))
    assert load(path) == ROWS


def test_any_word_matches_the_name_or_the_description_most_words_first() -> None:
    assert [c.name for c in matching(ROWS, "bar chart")] == ["BarGraph"]
    assert [c.name for c in matching(ROWS, "table")] == ["Table"]
    assert [c.name for c in matching(ROWS, "CARD content")] == ["Card"]
    assert [c.name for c in matching(ROWS, "table card")] == ["Table", "Card"]
    assert [c.name for c in matching(ROWS, "data table chart")] == ["Table", "BarGraph"]
    assert matching(ROWS, "audio") == []


def test_a_loose_query_still_finds_the_players() -> None:
    names = [c.name for c in matching(CATALOG, "audio player music playback")]
    assert names[0] == "Audio"
    assert "Video" in names


def test_no_words_list_every_name_with_its_line_and_words_answer_whole_rows() -> None:
    listing = matched(ROWS, "  ")
    assert isinstance(listing, Listing)
    assert listing.count == 3
    assert [line.name for line in listing.components] == ["Table", "Card", "BarGraph"]
    assert set(listing.components[0].model_dump()) == {"name", "description"}
    hits = matched(ROWS, "card")
    assert isinstance(hits, Matches)
    assert hits.count == 1
    assert hits.components[0].props == {
        "type": "object",
        "properties": {"title": {"type": "string"}},
    }
    assert hits.components[0].children is True
