"""A SQLite spec read: how to read the schema, then one document per table, and what is refused."""

import json

import pytest

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.sqlite.config import SqliteConfig
from vasishta.world.databases.sqlite.spec import COLUMNS, CREATED, describe
from vasishta.world.security.api.connection import Connection

TITLE = {"name": "title", "type": "TEXT", "description": "What it is about."}
NOTES = {
    "name": "notes",
    "description": "The notes kept.\nOne a row.",
    "columns": [TITLE, {"name": "raw"}],
}


def test_a_spec_with_no_tables_says_how_to_read_them() -> None:
    described = describe('{"version": "1"}')
    (schema,) = described.documents
    assert (schema.key, schema.hitl) == ("schema", True)
    content = json.loads(schema.content)
    assert content["summary"] == "Read the schema of this database."
    assert content["api"] == {
        "tool": "sqlite",
        "calls": [{"statement": CREATED}, {"statement": COLUMNS, "params": ["<a table's name>"]}],
    }
    assert isinstance(described.config, SqliteConfig)
    assert (described.config.version, len(described.config.hash)) == ("1", 64)
    assert described.auth == Connection(allowed_hosts=[])


def test_each_table_is_a_document_found_by_its_columns_even_one_named_schema() -> None:
    other = {"name": "schema", "columns": []}
    described = describe(json.dumps({"version": "1", "tables": [NOTES, other]}))
    _, notes, named = described.documents
    assert (notes.key, named.key) == ("table notes", "table schema")
    assert notes.hitl
    said = "The notes kept. One a row."
    assert notes.searchable == f"table notes {said} title What it is about. raw"
    assert json.loads(notes.content) == {
        "summary": "The notes kept.",
        "description": said,
        "api": {"tool": "sqlite", "table": "notes", "columns": [TITLE, {"name": "raw"}]},
    }


@pytest.mark.parametrize(
    ("text", "said"),
    [
        ("CREATE TABLE t (a)", "JSON"),
        ("{}", "version: Field required"),
        ('{"version": "1", "path": "/a.db"}', "path: Extra inputs"),
        ('{"version": "1", "tables": [{"name": "t"}]}', "tables.0.columns: Field required"),
    ],
)
def test_a_spec_that_is_not_one_is_refused_by_what_is_wrong(text: str, said: str) -> None:
    with pytest.raises(Refused) as refused:
        describe(text)
    assert refused.value.refusal is Refusal.PAYLOAD_INVALID
    assert said in refused.value.message
