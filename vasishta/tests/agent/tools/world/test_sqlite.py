"""The SQLite pipeline against real files: what is read, what is changed, what refuses."""

import json
import sqlite3
from contextlib import closing
from pathlib import Path
from uuid import UUID

import psycopg
import pytest
from psycopg.rows import DictRow
from pydantic import SecretStr

from tests.conftest import someone
from tests.world.fakes import USER, Embedder, host_for
from vasishta.agent.tools.world.sqlite import TRAITS, sqlite
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.sqlite.call import SqliteCall
from vasishta.world.databases.sqlite.spec import describe
from vasishta.world.security.api.public import Public
from vasishta.world.security.auth import Auth
from vasishta.world.security.credential import Credential, Secret
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.publish import published
from vasishta.world.services.service import Service

Connection = psycopg.AsyncConnection[DictRow]
SPEC = '{"version": "1"}'
#: A name with every character a URI reads as its own.
NAME = "my notes?mode=rwc#%41&é.db"
NOTES = "CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT UNIQUE, raw)"


@pytest.fixture
def host(encryption: Encryption, folder: Path) -> Host:
    return host_for(Embedder().app, encryption, files=folder / "kept")


@pytest.fixture
def path(folder: Path) -> Path:
    """A database of two notes, in a folder of its own."""
    made = folder / "data" / NAME
    made.parent.mkdir()
    with closing(sqlite3.connect(made, autocommit=True)) as wire:
        wire.execute(NOTES)
        wire.execute("INSERT INTO notes (title) VALUES ('a'), ('b')")
    return made


async def holding(host: Host, connection: Connection, value: str) -> UUID:
    """A user who holds this string for the service."""
    service = await Service.get(connection, "notes")
    auth = await Auth.for_service(connection, service.id, "api")
    user = await someone(connection)
    secret = Secret(value=SecretStr(value))
    await Credential.store(connection, host.encryption, auth.id, user, secret)
    return user


@pytest.fixture
async def user(host: Host, connection: Connection, path: Path) -> UUID:
    await published(host, connection, "notes", describe(SPEC), SPEC)
    return await holding(host, connection, str(path))


def call(statement: str, *params: object) -> SqliteCall:
    asked = {"service": "notes", "statement": statement, "params": params}
    return SqliteCall.model_validate(asked)


def held(path: Path) -> bytes:
    return path.read_bytes()


async def failed(host: Host, connection: Connection, user: UUID, asked: SqliteCall) -> Refused:
    with pytest.raises(Refused) as refused:
        await sqlite(host, connection, user, asked)
    return refused.value


async def test_rows_come_in_order_under_their_columns_even_two_of_one_name(
    host: Host, connection: Connection, user: UUID
) -> None:
    read = call("SELECT id, title, id FROM notes WHERE id > ? ORDER BY id", 0)
    response = await sqlite(host, connection, user, read)
    assert response.columns == ["id", "title", "id"]
    assert response.rows == [[1, "a", 1], [2, "b", 2]]
    assert (response.rowcount, response.error, response.ended) == (None, None, "closed")
    empty = await sqlite(host, connection, user, call("SELECT id FROM notes WHERE id = 9"))
    assert (empty.columns, empty.rows) == (["id"], [])


async def test_the_schema_document_gives_calls_that_run(
    host: Host, connection: Connection, user: UUID
) -> None:
    content = json.loads(describe(SPEC).documents[0].content)
    created, columns = content["api"]["calls"]
    made = await sqlite(host, connection, user, call(created["statement"]))
    assert made.rows == [["table", "notes", NOTES]]
    listed = await sqlite(host, connection, user, call(columns["statement"], "notes"))
    assert listed.rows is not None
    assert [row[:2] for row in listed.rows] == [["id", "INTEGER"], ["title", "TEXT"], ["raw", ""]]


async def test_a_change_is_made_and_kept(host: Host, connection: Connection, user: UUID) -> None:
    statement = "INSERT INTO notes (title) VALUES (?), (?) RETURNING id"
    made = await sqlite(host, connection, user, call(statement, "c", "d"))
    assert (made.rows, made.rowcount, made.error) == ([[3], [4]], 2, None)
    gone = await sqlite(host, connection, user, call("DELETE FROM notes WHERE id > 1"))
    assert (gone.columns, gone.rows, gone.rowcount) == (None, None, 3)
    left = await sqlite(host, connection, user, call("SELECT title FROM notes"))
    assert left.rows == [["a"]]


async def test_every_value_comes_back_as_it_was_given(
    host: Host, connection: Connection, user: UUID
) -> None:
    given = [2**63 - 1, -(2**63), 0.1, 5e-324, "é\0\U0001f600", "", None, True]
    marks = ", ".join("?" for _ in given)
    response = await sqlite(host, connection, user, call(f"SELECT {marks}", *given))
    assert response.rows == [[*given[:-1], 1]]
    assert json.loads(response.model_dump_json())["rows"] == response.rows
    odd = "SELECT 9e999, -9e999, 9e999 - 9e999, x'0001', CAST(x'63ff' AS TEXT), typeof(?)"
    response = await sqlite(host, connection, user, call(odd, 1.0))
    texts = ["Infinity", "-Infinity", None, {"base64": "AAE="}, {"base64": "Y/8="}, "real"]
    assert response.rows == [texts]
    assert json.loads(response.model_dump_json())["rows"] == [texts]


async def test_what_the_database_says_is_wrong_is_an_answer(
    host: Host, connection: Connection, user: UUID
) -> None:
    wrong = [
        (call("SELEC 1"), "SQLITE_ERROR", "syntax error"),
        (call("SELECT * FROM nowhere"), "SQLITE_ERROR", "no such table: nowhere"),
        (
            call("INSERT INTO notes (title) VALUES ('a')"),
            "SQLITE_CONSTRAINT_UNIQUE",
            "",
        ),
    ]
    for asked, code, said in wrong:
        response = await sqlite(host, connection, user, asked)
        assert response.error is not None
        assert response.error.code == code
        assert said in response.error.message


async def test_a_call_the_driver_cannot_make_is_refused_and_nothing_runs(
    host: Host, connection: Connection, user: UUID, path: Path
) -> None:
    before = held(path)
    wrong = [
        (call("DELETE FROM notes; SELECT 1"), "one statement"),
        (call("DELETE FROM notes WHERE id = ?"), "bindings"),
        (call("DELETE FROM notes", 1), "bindings"),
        (call("DELETE FROM notes WHERE id < ?", 2**63), "too large"),
        (call("DELETE FROM notes\0"), "null character"),
    ]
    for asked, said in wrong:
        refused = await failed(host, connection, user, asked)
        assert refused.refusal is Refusal.MALFORMED_CALL
        assert said in refused.message
    assert held(path) == before


@pytest.mark.usefixtures("user")
async def test_a_string_that_names_no_file_is_refused_and_never_said_back_or_made(
    host: Host, connection: Connection, path: Path
) -> None:
    locked = path.parent / "locked"
    locked.mkdir(mode=0)
    unreadable = path.parent / "unreadable.db"
    unreadable.touch(mode=0)
    wrong = [
        ("secret/notes.db", Refusal.CREDENTIAL_REJECTED),
        ("", Refusal.CREDENTIAL_REJECTED),
        (f"file://{path}", Refusal.CREDENTIAL_REJECTED),
        (str(path.parent / "secret.db"), Refusal.UNREACHABLE),
        (str(path.parent), Refusal.UNREACHABLE),
        (str(locked / "secret.db"), Refusal.UNREACHABLE),
        (str(unreadable), Refusal.UNREACHABLE),
        (f"{path}\0", Refusal.UNREACHABLE),
    ]
    for value, refusal in wrong:
        other = await holding(host, connection, value)
        refused = await failed(host, connection, other, call("SELECT 1"))
        assert refused.refusal is refusal
        assert "secret" not in refused.message
        assert str(path.parent) not in refused.message
    assert {one.name for one in path.parent.iterdir()} == {NAME, "locked", "unreadable.db"}


@pytest.mark.usefixtures("user")
async def test_a_file_that_is_no_database_is_said_by_sqlite(
    host: Host, connection: Connection, folder: Path
) -> None:
    words = folder / "words.db"
    words.write_text("only words " * 100)
    other = await holding(host, connection, str(words))
    response = await sqlite(host, connection, other, call("SELECT * FROM notes"))
    assert response.error is not None
    assert response.error.code == "SQLITE_NOTADB"


async def test_long_bytes_and_oversized_rows_become_files(
    host: Host, connection: Connection, user: UUID
) -> None:
    short, long = bytes(64), bytes(65)
    both = call(f"SELECT x'{short.hex()}', x'{long.hex()}'")
    response = await sqlite(host, connection, user, both)
    assert response.rows is not None
    ((shown, file),) = response.rows
    assert isinstance(shown, dict)
    assert isinstance(file, dict)
    assert set(shown) == {"base64"}
    assert (host.config.files / Path(str(file["path"])).name).read_bytes() == long
    big = "x" * host.config.response_chars
    response = await sqlite(host, connection, user, call("SELECT ? AS big", big))
    assert (response.columns, response.rows) == (["big"], None)
    assert response.file is not None
    assert response.file.content_type == "application/json"
    kept = json.loads((host.config.files / Path(response.file.path).name).read_bytes())
    assert kept == {"columns": ["big"], "rows": [[big]]}
    whole = await sqlite(host, connection, user, call("SELECT ? AS big", big), offload=False)
    assert (whole.rows, whole.file) == ([[big]], None)


@pytest.mark.usefixtures("service_id")
async def test_a_service_of_another_tool_or_sign_in_and_a_user_with_no_path_are_refused(
    host: Host, connection: Connection, user: UUID
) -> None:
    shop = SqliteCall(service="shop", statement="SELECT 1")
    assert (await failed(host, connection, USER, shop)).message == "shop is not a SQLite database"
    nobody = await someone(connection)
    refused = await failed(host, connection, nobody, call("SELECT 1"))
    assert refused.refusal is Refusal.CREDENTIAL_MISSING
    service = await Service.get(connection, "notes")
    await Auth.write(connection, service.id, "api", Public(allowed_hosts=[]))
    refused = await failed(host, connection, user, call("SELECT 1"))
    assert refused.message == "notes has no path to open"


def test_every_call_counts_as_a_change() -> None:
    assert not TRAITS.reads(SqliteCall(service="any", statement="SELECT 1"))
