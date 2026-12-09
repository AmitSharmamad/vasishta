"""Postgres: run one statement on an installed database and report exactly what it answered."""

import asyncio
import sys
from datetime import UTC, datetime
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.databases.postgres.call import PostgresCall
from vasishta.world.databases.postgres.checks import address, check
from vasishta.world.databases.postgres.result import PostgresResponse, read
from vasishta.world.databases.postgres.send import send
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service

NAME = "postgres"
DESCRIPTION = (
    "Run one SQL statement on an installed Postgres database by name: one whose document says "
    "tool postgres. Its document 'schema' holds the statement that reads its tables. Ask only "
    "for the columns and rows you need. Returns columns, rows, rowcount, elapsed_ms and error, "
    "the database's own code and message; ended is 'cap' when there were more rows than are "
    "carried, and 'deadline' or 'dropped' when the rows were cut off: a change may then not have "
    "been made. Numerics, dates and times come as Postgres's text. Long bytes and an oversized "
    "answer are kept as files. The connection string is attached on the server; never send it."
)


def never(call: BaseModel) -> bool:
    """The statement is not looked into, so every call counts as a change."""
    return not isinstance(call, PostgresCall)


TRAITS = Traits(reads=never, sends_out=True, untrusted=True, cites=True, offloads=True)


async def postgres[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID | None,
    call: PostgresCall,
    *,
    offload: bool = True,
) -> PostgresResponse:
    """Checks, then the string, then the one statement; unoffloaded, a long answer is whole."""
    service = await Service.get(connection, call.service)
    auth = await Auth.for_service(connection, service.id, "api")
    prepared = check(call, service.config, auth)
    now = datetime.fromtimestamp(host.now(), UTC)
    secret = await auth.secret(connection, host.http, host.encryption, user_id, now)
    given = address(secret, prepared.allowed_hosts)
    sent = await send(given, prepared, service.config.timeouts, host.config.body_bytes)
    limit = host.config.response_chars if offload else sys.maxsize
    return await asyncio.to_thread(read, sent, host.config, limit)
