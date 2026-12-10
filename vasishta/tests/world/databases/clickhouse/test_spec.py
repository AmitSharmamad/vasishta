"""A ClickHouse spec becomes a config, the hosts a string may name, and documents to find."""

import json

import pytest

from tests.world.databases.clickhouse.server import port, run
from vasishta.config import load
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.clickhouse.config import ClickhouseConfig
from vasishta.world.databases.clickhouse.result import read
from vasishta.world.databases.clickhouse.spec import TABLES, describe
from vasishta.world.security.api.basic import Basic

__all__ = ["port"]

TASKS = {
    "name": "app.tasks",
    "description": "What is to be done.\nOne row a task.",
    "columns": [
        {"name": "id", "type": "UInt64"},
        {"name": "title", "type": "String", "description": "In a few words."},
    ],
}


def spec(**parts: object) -> str:
    base = {"url": "https://db.example.test:8443", "hosts": ["db.example.test"], "version": "25.8"}
    return json.dumps(base | parts)


def test_a_spec_with_no_tables_says_how_to_read_them() -> None:
    described = describe(spec())
    (document,) = described.documents
    assert document.key == "schema"
    assert document.hitl
    api = json.loads(document.content)["api"]
    assert api == {"tool": "clickhouse", "statement": TABLES}
    assert described.auth == Basic(allowed_hosts=["db.example.test"])
    assert isinstance(described.config, ClickhouseConfig)
    assert (str(described.config.url), described.config.version) == (
        "https://db.example.test:8443/",
        "25.8",
    )


def test_each_table_is_a_document_found_by_its_columns_and_their_words() -> None:
    first, table = describe(spec(tables=[TASKS])).documents
    assert (first.key, table.key, table.hitl) == ("schema", "app.tasks", True)
    assert (
        table.searchable == "app.tasks What is to be done. One row a task. id title In a few words."
    )
    assert json.loads(table.content) == {
        "summary": "What is to be done.",
        "description": "What is to be done. One row a task.",
        "api": {"tool": "clickhouse", "table": "app.tasks", "columns": TASKS["columns"]},
    }


def test_a_fault_is_named_where_it_stands() -> None:
    wrong = [
        ("not json", "Invalid JSON"),
        (spec(hosts=[]), "hosts: "),
        (spec(url="clickhouse://u:p@h/d"), "url: "),
        (spec(tables=[{"name": "app.tasks"}]), "tables.0.columns: "),
        (spec(tables=[{"name": "schema", "columns": []}]), "tables.0.name: "),
    ]
    for text, said in wrong:
        with pytest.raises(Refused) as refused:
            describe(text)
        assert refused.value.refusal is Refusal.PAYLOAD_INVALID
        assert said in refused.value.message


async def test_the_schema_statement_reads_tables_as_the_spec_takes_them(port: int) -> None:
    made = "CREATE TABLE default.notes (id UInt64 COMMENT 'Its number', body String) "
    made += "ENGINE = MergeTree ORDER BY id COMMENT 'What was written'"
    assert (await run(port, made)).code is None
    try:
        response = read(await run(port, TABLES), load(), 10**6)
    finally:
        await run(port, "DROP TABLE default.notes")
    assert response.columns == ["name", "engine", "description", "columns", "sorting_key"]
    assert response.rows is not None
    (row,) = [one for one in response.rows if one[0] == "default.notes"]
    name, _, description, columns, _ = row
    table = {"name": name, "description": description, "columns": columns}
    (_, document) = describe(spec(tables=[table])).documents
    assert json.loads(document.content)["api"]["columns"] == [
        {"name": "id", "type": "UInt64", "description": "Its number"},
        {"name": "body", "type": "String"},
    ]
