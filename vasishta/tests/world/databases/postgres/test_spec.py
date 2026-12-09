"""A Postgres spec becomes a config, the hosts a string may name, and documents search can find."""

import json

import pytest

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.postgres.config import PostgresConfig
from vasishta.world.databases.postgres.spec import TABLES, describe
from vasishta.world.security.api.connection import Connection

TASKS = {
    "name": "public.tasks",
    "description": "What is to be done.\nOne row a task.",
    "columns": [
        {"name": "id", "type": "integer"},
        {"name": "title", "type": "text", "description": "In a few words."},
    ],
}


def spec(**parts: object) -> str:
    return json.dumps({"hosts": ["db.example.test"], "version": "17", **parts})


def test_a_spec_with_no_tables_says_how_to_read_them() -> None:
    described = describe(spec())
    (document,) = described.documents
    assert document.key == "schema"
    assert document.hitl
    api = json.loads(document.content)["api"]
    assert api == {"tool": "postgres", "statement": TABLES}
    assert described.auth == Connection(allowed_hosts=["db.example.test"])
    assert isinstance(described.config, PostgresConfig)
    assert described.config.version == "17"


def test_each_table_is_a_document_found_by_its_columns_and_their_words() -> None:
    first, table = describe(spec(tables=[TASKS])).documents
    assert (first.key, table.key, table.hitl) == ("schema", "public.tasks", True)
    assert table.searchable == (
        "public.tasks What is to be done. One row a task. id title In a few words."
    )
    assert json.loads(table.content) == {
        "summary": "What is to be done.",
        "description": "What is to be done. One row a task.",
        "api": {"tool": "postgres", "table": "public.tasks", "columns": TASKS["columns"]},
    }


def test_another_text_is_another_hash() -> None:
    one, other = describe(spec()).config, describe(spec(tables=[TASKS])).config
    assert isinstance(one, PostgresConfig)
    assert isinstance(other, PostgresConfig)
    assert one.hash != other.hash


def test_a_fault_is_named_where_it_stands() -> None:
    wrong = [
        ("not json", "Invalid JSON"),
        (spec(hosts=[]), "hosts: "),
        (spec(url="postgresql://u:p@h/d"), "url: "),
        (spec(tables=[{"name": "public.tasks"}]), "tables.0.columns: "),
        (spec(tables=[{"name": "schema", "columns": []}]), "tables.0.name: "),
    ]
    for text, said in wrong:
        with pytest.raises(Refused) as refused:
            describe(text)
        assert refused.value.refusal is Refusal.PAYLOAD_INVALID
        assert said in refused.value.message
