"""SQLite: run one statement on an installed database file and report exactly what it answered."""

import asyncio
import sys
from datetime import UTC, datetime
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.databases.sqlite.call import SqliteCall
from vasishta.world.databases.sqlite.checks import check, located
from vasishta.world.databases.sqlite.result import SqliteResponse, read
from vasishta.world.databases.sqlite.send import send
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service

NAME = "sqlite"
DESCRIPTION = (
    "Run one SQL statement on an installed SQLite database by name: one whose document says tool "
    "sqlite. Its document 'schema' holds the statements that read its tables. Each call is its "
    "own transaction, done when it answers. Returns columns, rows, rowcount, elapsed_ms, and "
    "error, with SQLite's own code and message, when the statement failed. Bytes come as "
    "{'base64': ...}; long bytes and oversized rows are kept as files. ended is 'cap' when there "
    "were more rows than are carried, and 'deadline' when the rows were cut off: a change was "
    "then not made. No other file can be attached, and VACUUM is not available. The file's path "
    "is kept on the server; never send one."
)


def never(call: BaseModel) -> bool:
    """The statement is not looked into, so every call counts as a change."""
    return not isinstance(call, SqliteCall)


TRAITS = Traits(reads=never, sends_out=True, untrusted=True, cites=True, offloads=True)


async def sqlite[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID | None,
    call: SqliteCall,
    *,
    offload: bool = True,
) -> SqliteResponse:
    """Checks, then the path, then the one statement; unoffloaded, a long answer is whole."""
    service = await Service.get(connection, call.service)
    auth = await Auth.for_service(connection, service.id, "api")
    config = check(call, service.config, auth)
    now = datetime.fromtimestamp(host.now(), UTC)
    secret = await auth.secret(connection, host.http, host.encryption, user_id, now)
    sent = await send(call, located(secret), config.timeouts, host.config.body_bytes)
    limit = host.config.response_chars if offload else sys.maxsize
    return await asyncio.to_thread(read, sent, host.config, limit)
