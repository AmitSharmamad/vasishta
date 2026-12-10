"""ClickHouse: run one statement on an installed database and report exactly what it answered."""

import asyncio
import sys
from datetime import UTC, datetime
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.databases.clickhouse.call import ClickhouseCall
from vasishta.world.databases.clickhouse.checks import check
from vasishta.world.databases.clickhouse.result import ClickhouseResponse, read
from vasishta.world.databases.clickhouse.send import send
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service

NAME = "clickhouse"
DESCRIPTION = (
    "Run one SQL statement on an installed ClickHouse database by name: one whose document says "
    "tool clickhouse. Its document 'schema' holds the statement that reads its tables. Ask only "
    "for the columns and rows you need. Returns columns, types, rows, elapsed_ms and error, "
    "ClickHouse's own code and message; ended is 'cap' when there were more rows than are "
    "carried, and 'deadline' or 'dropped' when the answer was cut off. A statement that names its "
    "own FORMAT answers in text. An oversized answer is kept as a file. The sign-in is attached on "
    "the server; never send it."
)


def never(call: BaseModel) -> bool:
    """The statement is not looked into, so every call counts as a change."""
    return not isinstance(call, ClickhouseCall)


TRAITS = Traits(reads=never, sends_out=True, untrusted=True, cites=True, offloads=True)


async def clickhouse[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID | None,
    call: ClickhouseCall,
    *,
    offload: bool = True,
) -> ClickhouseResponse:
    """Checks, then the sign-in, then the one statement; unoffloaded, a long answer is whole."""
    service = await Service.get(connection, call.service)
    auth = await Auth.for_service(connection, service.id, "api")
    prepared = check(call, service.config, auth)
    now = datetime.fromtimestamp(host.now(), UTC)
    secret = await auth.secret(connection, host.http, host.encryption, user_id, now)
    attachment = prepared.scheme.attach(secret, prepared.request, now)
    sent = await send(host.http, prepared, attachment, host.config.body_bytes)
    limit = host.config.response_chars if offload else sys.maxsize
    return await asyncio.to_thread(read, sent, host.config, limit)
