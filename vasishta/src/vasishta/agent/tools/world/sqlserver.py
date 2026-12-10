"""SQL Server: run one statement on an installed database and report exactly what it answered."""

import asyncio
import sys
from datetime import UTC, datetime
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.databases.sqlserver.call import SqlserverCall
from vasishta.world.databases.sqlserver.checks import address, check
from vasishta.world.databases.sqlserver.result import SqlserverResponse, read
from vasishta.world.databases.sqlserver.send import send
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service

NAME = "sqlserver"
DESCRIPTION = (
    "Run one T-SQL statement on an installed SQL Server database by name: one whose document "
    "says tool sqlserver. Its document 'schema' holds the statement that reads its tables. Ask "
    "only for the columns and rows you need. A batch runs until its first error; the rows are "
    "those of its first statement that returns a table. Returns columns, rows, rowcount, "
    "elapsed_ms and error, the database's own number and message; ended is 'cap' when there "
    "were more rows than are carried, and 'deadline' or 'dropped' when the rows were cut off: a "
    "change may then not have been made. Decimals a number would change come as text, times as "
    "ISO 8601. Long bytes and an oversized answer are kept as files. The sign-in is attached on "
    "the server; never send it."
)


def never(call: BaseModel) -> bool:
    """The statement is not looked into, so every call counts as a change."""
    return not isinstance(call, SqlserverCall)


TRAITS = Traits(reads=never, sends_out=True, untrusted=True, cites=True, offloads=True)


async def sqlserver[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID | None,
    call: SqlserverCall,
    *,
    offload: bool = True,
) -> SqlserverResponse:
    """Checks, then the sign-in, then the one statement; unoffloaded, a long answer is whole."""
    service = await Service.get(connection, call.service)
    auth = await Auth.for_service(connection, service.id, "api")
    config, basic = check(call, service.config, auth)
    now = datetime.fromtimestamp(host.now(), UTC)
    secret = await auth.secret(connection, host.http, host.encryption, user_id, now)
    given = address(config, secret, basic.allowed_hosts)
    sent = await send(call, given, config.timeouts, host.config.body_bytes)
    limit = host.config.response_chars if offload else sys.maxsize
    return await asyncio.to_thread(read, sent, host.config, limit)
