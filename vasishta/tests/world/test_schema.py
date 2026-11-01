"""The schema keeps the rules every table must keep."""

import psycopg
from psycopg.rows import DictRow

TABLES = {
    "services",
    "documents",
    "embeddings",
    "auth",
    "service_auth",
    "credentials",
    "webhooks",
    "timers",
    "events",
    "notifications",
    "apps",
}


async def column(connection: psycopg.AsyncConnection[DictRow], query: str) -> list[object]:
    cursor = await connection.execute(query)
    return [next(iter(row.values())) for row in await cursor.fetchall()]


async def test_every_table_exists_with_a_primary_key(
    connection: psycopg.AsyncConnection[DictRow],
) -> None:
    tables = await column(
        connection,
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'world'",
    )
    assert set(tables) == TABLES
    keyed = await column(
        connection,
        "SELECT table_name FROM information_schema.table_constraints"
        " WHERE table_schema = 'world' AND constraint_type = 'PRIMARY KEY'",
    )
    assert set(keyed) == TABLES


async def test_every_foreign_key_cascades(connection: psycopg.AsyncConnection[DictRow]) -> None:
    rules = await column(
        connection,
        "SELECT delete_rule FROM information_schema.referential_constraints"
        " WHERE constraint_schema = 'world'",
    )
    assert rules
    assert set(rules) == {"CASCADE"}


async def test_every_jsonb_column_says_whose_shape_it_is(
    connection: psycopg.AsyncConnection[DictRow],
) -> None:
    unexplained = await column(
        connection,
        "SELECT c.column_name FROM information_schema.columns c"
        " JOIN pg_class t ON t.relname = c.table_name"
        " JOIN pg_namespace n ON n.oid = t.relnamespace AND n.nspname = c.table_schema"
        " LEFT JOIN pg_description d ON d.objoid = t.oid AND d.objsubid = c.ordinal_position"
        " WHERE c.table_schema = 'world' AND c.data_type = 'jsonb' AND d.description IS NULL",
    )
    assert unexplained == []
