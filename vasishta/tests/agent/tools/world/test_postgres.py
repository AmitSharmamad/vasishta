"""The Postgres tool against a real database: what it answers, what it refuses, what it keeps."""

import json
from collections.abc import AsyncIterator
from pathlib import Path
from uuid import UUID

import psycopg
import pytest
from psycopg.conninfo import make_conninfo
from psycopg.rows import DictRow
from pydantic import JsonValue, SecretStr

from tests.conftest import someone
from tests.world.databases.postgres.tables import DSN, HOST, LOW, PASSWORD, Made, making
from tests.world.fakes import USER, Embedder, host_for
from vasishta.agent.tools.world.postgres import TRAITS, postgres
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.postgres.call import PostgresCall
from vasishta.world.databases.postgres.result import PostgresResponse
from vasishta.world.databases.postgres.spec import TABLES, describe
from vasishta.world.security.api.key import Key
from vasishta.world.security.auth import Auth
from vasishta.world.security.credential import Credential, Secret
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.publish import published
from vasishta.world.services.service import Service

Connection = psycopg.AsyncConnection[DictRow]
TITLES = ["water 100% of the plants", "rest"]


@pytest.fixture
async def made() -> AsyncIterator[Made]:
    async with making() as made:
        yield made


@pytest.fixture
def host(encryption: Encryption, folder: Path) -> Host:
    return host_for(Embedder().app, encryption, files=folder)


async def holding(host: Host, connection: Connection, dsn: str) -> UUID:
    """A user who holds this connection string for the service."""
    service = await Service.get(connection, "tasks")
    auth = await Auth.for_service(connection, service.id, "api")
    user = await someone(connection)
    secret = Secret(value=SecretStr(dsn))
    await Credential.store(connection, host.encryption, auth.id, user, secret)
    return user


@pytest.fixture
async def user(host: Host, connection: Connection) -> UUID:
    text = json.dumps({"hosts": [HOST], "version": "17"})
    await published(host, connection, "tasks", describe(text), text)
    return await holding(host, connection, DSN)


def call(statement: str, *params: JsonValue) -> PostgresCall:
    return PostgresCall(service="tasks", statement=statement, params=list(params))


async def failed(host: Host, connection: Connection, user: UUID, asked: PostgresCall) -> Refused:
    with pytest.raises(Refused) as refused:
        await postgres(host, connection, user, asked)
    return refused.value


def code(response: PostgresResponse) -> str | None:
    return None if response.error is None else response.error.code


async def test_a_read_answers_columns_and_rows_and_the_statement_goes_as_written(
    host: Host, connection: Connection, user: UUID, made: Made
) -> None:
    asked = f"SELECT id, title, id FROM {made.name}.tasks WHERE title LIKE '%100%%' AND id = $1"
    response = await postgres(host, connection, user, call(asked, 1))
    assert response.columns == ["id", "title", "id"]
    assert response.rows == [[1, TITLES[0], 1]]
    assert (response.rowcount, response.ended, response.error) == (1, "closed", None)
    none = await postgres(host, connection, user, call(asked, 9))
    assert (none.columns, none.rows, none.rowcount) == (["id", "title", "id"], [], 0)


async def test_a_change_is_made_and_stays(
    host: Host, connection: Connection, user: UUID, made: Made
) -> None:
    asked = f"UPDATE {made.name}.tasks SET title = $1 WHERE id = 2"
    response = await postgres(host, connection, user, call(asked, "nap"))
    assert (response.columns, response.rows, response.rowcount) == (None, None, 1)
    assert await made.titles() == [TITLES[0], "nap"]


async def test_one_statement_a_call(
    host: Host, connection: Connection, user: UUID, made: Made
) -> None:
    two = f"DELETE FROM {made.name}.tasks; SELECT 1"
    assert code(await postgres(host, connection, user, call(two))) == "42601"
    assert await made.titles() == TITLES


async def test_the_databases_own_error_is_an_answer(
    host: Host, connection: Connection, user: UUID, made: Made
) -> None:
    missing = await postgres(host, connection, user, call(f"SELECT titel FROM {made.name}.tasks"))
    assert missing.error is not None
    assert (missing.error.code, missing.error.position) == ("42703", 8)
    assert "titel" in missing.error.message
    assert "tasks.title" in (missing.error.hint or "")
    asked = f"INSERT INTO {made.name}.tasks (id) VALUES (1)"
    twice = await postgres(host, connection, user, call(asked))
    assert twice.error is not None
    assert (twice.error.code, twice.error.detail) == ("23505", "Key (id)=(1) already exists.")
    late = await postgres(host, connection, user, call("SELECT 1 / (3 - generate_series(1, 5))"))
    assert (code(late), late.columns, late.rows) == ("22012", None, None)


async def test_a_change_that_fails_only_as_it_commits_is_an_error_and_not_made(
    host: Host, connection: Connection, user: UUID, made: Made
) -> None:
    asked = f"INSERT INTO {made.name}.tasks (id, list_id) VALUES (3, 99) RETURNING id"
    response = await postgres(host, connection, user, call(asked))
    assert (code(response), response.rows) == ("23503", None)
    assert await made.titles() == TITLES


async def test_text_the_wire_would_cut_is_refused_and_never_sent(
    host: Host, connection: Connection, user: UUID, made: Made
) -> None:
    cut = f"DELETE FROM {made.name}.tasks\0 WHERE id = 1"
    for asked in (call(cut), call("SELECT $1", "a\0b"), call("SELECT $1", "\ud800")):
        refused = await failed(host, connection, user, asked)
        assert refused.refusal is Refusal.MALFORMED_CALL
    assert await made.titles() == TITLES


async def test_copy_to_the_caller_is_refused(
    host: Host, connection: Connection, user: UUID, made: Made
) -> None:
    table = f"{made.name}.tasks"
    for asked in (call(f"COPY {table} TO STDOUT"), call(f"COPY {table} FROM STDIN")):
        refused = await failed(host, connection, user, asked)
        assert refused.refusal is Refusal.MALFORMED_CALL
        assert refused.message.startswith("COPY")


async def test_long_bytes_and_an_oversized_answer_become_files(
    host: Host, connection: Connection, user: UUID
) -> None:
    bytes_asked = call("SELECT decode(repeat('ab', 65), 'hex'), ARRAY['\\x00'::bytea]")
    response = await postgres(host, connection, user, bytes_asked)
    assert response.rows is not None
    file, short = response.rows[0]
    assert isinstance(file, dict)
    assert short == ["AA=="]
    assert (host.config.files / Path(str(file["path"])).name).read_bytes() == b"\xab" * 65
    big = call("SELECT i, repeat('é', 100) AS said FROM generate_series(1, 1000) i")
    response = await postgres(host, connection, user, big)
    assert (response.columns, response.rows, response.rowcount) == (["i", "said"], None, 1000)
    assert response.file is not None
    kept = json.loads((host.config.files / Path(response.file.path).name).read_bytes())
    whole = await postgres(host, connection, user, big, offload=False)
    assert kept == {"columns": ["i", "said"], "rows": whole.rows}


async def test_the_schema_statement_reads_what_the_spec_takes_and_only_what_the_sign_in_may(
    host: Host, connection: Connection, user: UUID, made: Made
) -> None:
    response = await postgres(host, connection, user, call(TABLES), offload=False)
    assert response.columns == ["name", "kind", "description", "columns", "keys"]
    found = {str(row[0]).removeprefix(f"{made.name}."): row for row in response.rows or []}
    _, kind, description, columns, keys = found["tasks"]
    assert (kind, description, found["open"][1]) == ("table", "What is to be done.", "view")
    assert isinstance(columns, list)
    assert columns[1] == {"name": "title", "type": "text", "description": "In a few words."}
    assert keys == [
        f"FOREIGN KEY (list_id) REFERENCES {made.name}.lists(id) DEFERRABLE INITIALLY DEFERRED",
        "PRIMARY KEY (id)",
    ]
    tables = [{"name": r[0], "description": r[2], "columns": r[3]} for r in response.rows or []]
    text = json.dumps({"hosts": [HOST], "version": "17", "tables": tables})
    assert f"{made.name}.tasks" in {one.key for one in describe(text).documents}
    low = await holding(host, connection, make_conninfo(DSN, options=LOW))
    fewer = await postgres(host, connection, low, call(TABLES), offload=False)
    assert fewer.error is None
    assert not [row for row in fewer.rows or [] if str(row[0]).startswith(made.name)]


@pytest.mark.usefixtures("user")
async def test_the_strings_own_options_are_kept_and_what_its_role_may_not_is_an_answer(
    host: Host, connection: Connection, made: Made
) -> None:
    low = await holding(host, connection, make_conninfo(DSN, options=LOW))
    asked = "SELECT current_user::text, current_setting('statement_timeout')"
    response = await postgres(host, connection, low, call(asked))
    assert response.rows == [["pg_monitor", "0"]]
    denied = await postgres(host, connection, low, call(f"SELECT * FROM {made.name}.tasks"))
    assert code(denied) == "42501"


@pytest.mark.usefixtures("user")
async def test_a_string_the_database_rejects_or_no_string_asks_for_another(
    host: Host, connection: Connection
) -> None:
    for wrong in ({"password": "hunter"}, {"user": "hunter"}, {"dbname": "hunter"}):
        other = await holding(host, connection, make_conninfo(DSN, **wrong))
        refused = await failed(host, connection, other, call("SELECT 1"))
        assert refused.refusal is Refusal.CREDENTIAL_REJECTED
        assert "hunter" not in refused.message
        assert PASSWORD not in refused.message
    nobody = await someone(connection)
    refused = await failed(host, connection, nobody, call("SELECT 1"))
    assert refused.refusal is Refusal.CREDENTIAL_MISSING


@pytest.mark.usefixtures("user")
async def test_a_host_not_allowed_or_not_answering_refuses(
    host: Host, connection: Connection
) -> None:
    elsewhere = await holding(host, connection, make_conninfo(DSN, host="evil.test"))
    refused = await failed(host, connection, elsewhere, call("SELECT 1"))
    assert refused.refusal is Refusal.HOST_NOT_ALLOWED
    silent = await holding(host, connection, make_conninfo(DSN, port=1))
    refused = await failed(host, connection, silent, call("SELECT 1"))
    assert refused.refusal is Refusal.UNREACHABLE
    assert PASSWORD not in refused.message


@pytest.mark.usefixtures("service_id")
async def test_a_service_of_another_tool_or_another_sign_in_is_not_called(
    host: Host, connection: Connection, user: UUID
) -> None:
    refused = await failed(
        host, connection, USER, PostgresCall(service="shop", statement="SELECT 1")
    )
    assert refused.message == "shop is not a Postgres database"
    service = await Service.get(connection, "tasks")
    key = Key(allowed_hosts=[HOST], place="header", name="key")
    await Auth.write(connection, service.id, "api", key)
    refused = await failed(host, connection, user, call("SELECT 1"))
    assert refused.message == "tasks has no connection string"


def test_every_call_counts_as_a_change() -> None:
    assert not TRAITS.reads(PostgresCall(service="any", statement="SELECT 1"))
