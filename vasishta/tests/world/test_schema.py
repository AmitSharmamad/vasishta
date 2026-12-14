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


async def test_every_foreign_key_cascades_but_an_apps_link_to_its_service(
    connection: psycopg.AsyncConnection[DictRow],
) -> None:
    rules = await column(
        connection,
        "SELECT k.table_name || '.' || k.column_name || ' ' || r.delete_rule"
        " FROM information_schema.referential_constraints r"
        " JOIN information_schema.key_column_usage k"
        " ON k.constraint_schema = r.constraint_schema AND k.constraint_name = r.constraint_name"
        " WHERE r.constraint_schema = 'world'",
    )
    assert rules
    kept = {rule for rule in rules if not str(rule).endswith(" CASCADE")}
    assert kept == {"apps.service_id SET NULL"}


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
