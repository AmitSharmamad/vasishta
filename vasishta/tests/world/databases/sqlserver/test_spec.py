"""A SQL Server spec becomes a config, a user-and-password sign-in, and documents search finds."""

import json
from uuid import uuid4

import pytest

from tests.world.databases.sqlserver.server import port, run
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.sqlserver.config import SqlserverConfig
from vasishta.world.databases.sqlserver.spec import TABLES, describe
from vasishta.world.security.api.basic import Basic

__all__ = ["port"]

TASKS = {
    "name": "dbo.tasks",
    "description": "What is to be done.\nOne row a task.",
    "columns": [
        {"name": "id", "type": "int"},
        {"name": "title", "type": "nvarchar", "description": "In a few words."},
    ],
}


def spec(**parts: object) -> str:
    return json.dumps(
        {"url": "mssql://db.example.test/sales", "hosts": ["db.example.test"], "version": "2022"}
        | parts
    )


def test_a_spec_with_no_tables_says_how_to_read_them() -> None:
    described = describe(spec())
    (document,) = described.documents
    assert document.key == "schema"
    assert document.hitl
    api = json.loads(document.content)["api"]
    assert api == {"tool": "sqlserver", "statement": TABLES}
    assert described.auth == Basic(allowed_hosts=["db.example.test"])
    assert isinstance(described.config, SqlserverConfig)
    assert (described.config.version, str(described.config.url)) == (
        "2022",
        "mssql://db.example.test/sales",
    )


def test_each_table_is_a_document_found_by_its_columns_and_their_words() -> None:
    first, table = describe(spec(tables=[TASKS])).documents
    assert (first.key, table.key, table.hitl) == ("schema", "dbo.tasks", True)
    assert (
        table.searchable == "dbo.tasks What is to be done. One row a task. id title In a few words."
    )
    assert json.loads(table.content) == {
        "summary": "What is to be done.",
        "description": "What is to be done. One row a task.",
        "api": {"tool": "sqlserver", "table": "dbo.tasks", "columns": TASKS["columns"]},
    }


def test_a_fault_is_named_where_it_stands() -> None:
    wrong = [
        ("not json", "Invalid JSON"),
        (spec(hosts=[]), "hosts: "),
        (spec(string="Server=h"), "string: "),
        (spec(tables=[{"name": "dbo.tasks"}]), "tables.0.columns: "),
        (spec(tables=[{"name": "tasks", "columns": []}]), "tables.0.name: "),
    ]
    for text, said in wrong:
        with pytest.raises(Refused) as refused:
            describe(text)
        assert refused.value.refusal is Refusal.PAYLOAD_INVALID
        assert said in refused.value.message


async def test_the_schema_statement_reads_tables_columns_descriptions_and_keys(port: int) -> None:
    base = f"t_{uuid4().hex}"
    assert (await run(port, f"CREATE DATABASE {base}")).error is None
    for statement in [
        f"CREATE TABLE {base}.dbo.owners (id int PRIMARY KEY)",
        (
            f"CREATE TABLE {base}.dbo.tasks (id int PRIMARY KEY, "
            f"owner int REFERENCES {base}.dbo.owners (id), title nvarchar(80))"
        ),
        (
            f"EXEC {base}.sys.sp_addextendedproperty 'MS_Description', 'One row a task.', "
            "'SCHEMA', 'dbo', 'TABLE', 'tasks'"
        ),
        (
            f"EXEC {base}.sys.sp_addextendedproperty 'MS_Description', 'In a few words.', "
            "'SCHEMA', 'dbo', 'TABLE', 'tasks', 'COLUMN', 'title'"
        ),
    ]:
        assert (await run(port, statement)).error is None, statement
    sent = await run(port, TABLES, database=base)
    await run(port, f"DROP DATABASE {base}")
    assert sent.error is None
    assert sent.columns == ["name", "kind", "description", "columns", "keys", "references"]
    owners, tasks = sent.rows
    assert owners[:3] == ("dbo.owners", "table", "")
    assert tasks[:3] == ("dbo.tasks", "table", "One row a task.")
    assert isinstance(tasks[3], str)
    assert json.loads(tasks[3])[2] == {
        "name": "title",
        "type": "nvarchar",
        "description": "In a few words.",
    }
    assert isinstance(tasks[5], str)
    assert json.loads(tasks[5]) == [{"column": "owner", "table": "dbo.owners", "to": "id"}]
