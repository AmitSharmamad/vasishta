"""A MySQL spec becomes a config, a sign-in held to its hosts, and documents search can find."""

import json

import pytest

from tests.world.databases.mysql.server import database, port, run, string
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.mysql.config import MysqlConfig
from vasishta.world.databases.mysql.spec import TABLES, describe
from vasishta.world.security.api.basic import Basic

__all__ = ["database", "port"]

TASKS = {
    "name": "shop.tasks",
    "description": "What is to be done.\nOne row a task.",
    "columns": [
        {"name": "id", "type": "int"},
        {"name": "title", "type": "text", "description": "In a few words."},
    ],
}


def spec(**parts: object) -> str:
    address = {"url": "mysql://db.example.test:3306/shop", "hosts": ["db.example.test"]}
    return json.dumps({**address, "version": "8.4", **parts})


def test_a_spec_with_no_tables_says_how_to_read_them() -> None:
    described = describe(spec())
    (document,) = described.documents
    assert document.key == "schema"
    assert document.hitl
    assert json.loads(document.content)["api"] == {"tool": "mysql", "statement": TABLES}
    assert described.auth == Basic(allowed_hosts=["db.example.test"])
    assert isinstance(described.config, MysqlConfig)
    assert (described.config.version, str(described.config.url)) == (
        "8.4",
        "mysql://db.example.test:3306/shop",
    )


def test_each_table_is_a_document_found_by_its_columns_and_their_words() -> None:
    first, table = describe(spec(tables=[TASKS])).documents
    assert (first.key, table.key) == ("schema", "shop.tasks")
    assert table.searchable == (
        "shop.tasks What is to be done. One row a task. id title In a few words."
    )
    assert json.loads(table.content) == {
        "summary": "What is to be done.",
        "description": "What is to be done. One row a task.",
        "api": {"tool": "mysql", "table": "shop.tasks", "columns": TASKS["columns"]},
    }


def test_a_fault_is_named_where_it_stands() -> None:
    wrong = [
        ("not json", "Invalid JSON"),
        (spec(hosts=[]), "hosts: List should have at least 1 item"),
        (spec(tables=[{**TASKS, "name": "tasks"}]), "name the table with its database"),
    ]
    for text, said in wrong:
        with pytest.raises(Refused) as refused:
            describe(text)
        assert refused.value.refusal is Refusal.PAYLOAD_INVALID
        assert said in refused.value.message, text


async def test_the_schema_statement_reads_tables_columns_comments_and_keys(
    port: int, database: str
) -> None:
    sent = await run(TABLES, given=string(port))
    assert sent.error is None
    assert sent.columns is not None
    assert [name for name, _ in sent.columns] == ["name", "kind", "description", "columns", "keys"]
    found = {(row[0] or b"").decode(): row for row in sent.rows}
    tasks = found[f"{database}.tasks"]
    assert tasks[1:3] == [b"table", b"What is to be done."]
    columns = json.loads(tasks[3] or b"")
    assert {"name": "title", "type": "text", "description": "In a few words."} in columns
    keys = json.loads(tasks[4] or b"")
    assert f"tasks_ibfk_1 (list_id) REFERENCES {database}.lists (id)" in keys
