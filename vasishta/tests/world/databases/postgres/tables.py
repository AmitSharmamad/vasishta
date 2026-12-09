"""A schema of one test's own in the test database, and a relay that can lose its answers."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from ipaddress import IPv4Address
from uuid import UUID, uuid4

import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo
from psycopg.rows import TupleRow
from pydantic import JsonValue, SecretStr

from vasishta.config import load
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.postgres.call import PostgresCall
from vasishta.world.databases.postgres.checks import address, check
from vasishta.world.databases.postgres.config import PostgresConfig
from vasishta.world.databases.postgres.send import Sent, send
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.auth import Auth

DSN = load().dsn.get_secret_value()
GIVEN = conninfo_to_dict(DSN)
HOST = str(GIVEN["host"])
PASSWORD = str(GIVEN["password"])
#: A role every Postgres has, which may read no table of ours.
LOW = "-c role=pg_monitor"
CONFIG = PostgresConfig(version="17", hash="h")
#: The name that leads here too and is not this machine's by the list, so it must be encrypted.
OUTSIDE = str(IPv4Address(0))
AUTH = Auth(
    id=UUID(int=0), kind="api", config=Connection(allowed_hosts=[HOST, "127.0.0.1", OUTSIDE])
)
CAP = 1024 * 1024
TABLES = """
    CREATE TABLE {0}.lists (id int PRIMARY KEY, name text NOT NULL);
    CREATE TABLE {0}.tasks (id int PRIMARY KEY, title text, done boolean DEFAULT false,
        list_id int REFERENCES {0}.lists (id) DEFERRABLE INITIALLY DEFERRED);
    COMMENT ON TABLE {0}.tasks IS 'What is to be done.';
    COMMENT ON COLUMN {0}.tasks.title IS 'In a few words.';
    CREATE VIEW {0}.open AS SELECT id, title FROM {0}.tasks WHERE NOT done;
    INSERT INTO {0}.lists VALUES (1, 'home');
    INSERT INTO {0}.tasks VALUES (1, 'water 100% of the plants', false, 1), (2, 'rest', true, 1);
"""


@dataclass(frozen=True)
class Made:
    """The schema by name, and a look at it from outside the call being tested."""

    name: str
    connection: psycopg.AsyncConnection[TupleRow]

    async def titles(self) -> list[str]:
        query = sql.SQL("SELECT title FROM {}.tasks ORDER BY id").format(sql.Identifier(self.name))
        return [row[0] for row in await (await self.connection.execute(query)).fetchall()]

    async def holds(self, application: str, count: int) -> bool:
        """Whether the database comes to hold this many connections under the name, within 5 s."""
        query = "SELECT count(*) FROM pg_stat_activity WHERE application_name = %s"
        for _ in range(100):
            row = await (await self.connection.execute(query, (application,))).fetchone()
            if row == (count,):
                return True
            await asyncio.sleep(0.05)
        return False


@asynccontextmanager
async def making() -> AsyncIterator[Made]:
    """The schema with its tables, committed, since a call has its own connection; then dropped."""
    name = f"postgres_{uuid4().hex}"
    named = sql.Identifier(name)
    async with await psycopg.AsyncConnection.connect(DSN, autocommit=True) as connection:
        await connection.execute(sql.SQL("CREATE SCHEMA {}").format(named))
        try:
            await connection.execute(sql.SQL(TABLES).format(named))
            yield Made(name, connection)
        finally:
            await connection.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(named))


@dataclass
class Relay:
    """Passes bytes to the database and back, until a statement holds the mark.

    That one still goes through; its answer does not, and `drops` closes the connection too.
    """

    mark: bytes = b"unheard"
    drops: bool = False
    heard: bytes = b""
    muted: bool = False
    writers: list[asyncio.StreamWriter] = field(default_factory=list)

    async def out(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        while data := await reader.read(65536):
            self.heard += data
            self.muted = self.muted or self.mark in data
            writer.write(data)
        writer.close()

    async def back(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        while data := await reader.read(65536):
            if not self.muted:
                writer.write(data)
            elif self.drops:
                break
        writer.close()

    async def serve(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        port = int(GIVEN.get("port") or 5432)
        answers, database = await asyncio.open_connection(HOST, port)
        self.writers += [writer, database]
        await asyncio.gather(self.out(reader, database), self.back(answers, writer))


@asynccontextmanager
async def relaying(relay: Relay) -> AsyncIterator[str]:
    """The connection string that goes through the relay."""
    server = await asyncio.start_server(relay.serve, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    try:
        yield make_conninfo(DSN, host="127.0.0.1", port=port)
    finally:
        server.close()
        for writer in relay.writers:
            writer.close()


async def run(
    statement: str,
    *params: JsonValue,
    dsn: str = DSN,
    timeouts: Timeouts | None = None,
    cap: int = CAP,
) -> Sent:
    """The statement through the checks and the wire, with no service around it."""
    call = PostgresCall(service="s", statement=statement, params=list(params))
    prepared = check(call, CONFIG, AUTH)
    given = address(SecretStr(dsn), prepared.allowed_hosts)
    return await send(given, prepared, timeouts or Timeouts(), cap)
