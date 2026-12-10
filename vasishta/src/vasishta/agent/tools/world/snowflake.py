"""Snowflake: run one statement on an installed account and report exactly what it answered."""

import asyncio
import sys
from datetime import UTC, datetime
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.databases.snowflake.call import SnowflakeCall
from vasishta.world.databases.snowflake.checks import check
from vasishta.world.databases.snowflake.result import SnowflakeResponse, read
from vasishta.world.databases.snowflake.send import send
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service

NAME = "snowflake"
DESCRIPTION = (
    "Run one SQL statement on an installed Snowflake account by name: one whose document says "
    "tool snowflake. Its document 'schema' holds the statement that reads its tables. Ask only "
    "for the columns and rows you need. Returns columns, rows, rowcount, elapsed_ms and error, "
    "Snowflake's own code, SQL state and message; ended is 'cap' when there were more rows than "
    "are carried, and 'deadline' or 'dropped' when the rows were cut off: a change may then not "
    "have been made. rowcount is the rows of the result: for a change, one row of its counts, "
    "which the rows themselves hold. Every value comes as Snowflake's text. An oversized answer "
    "is kept as a "
    "file. The access token is attached on the server; never send it."
)


def never(call: BaseModel) -> bool:
    """The statement is not looked into, so every call counts as a change."""
    return not isinstance(call, SnowflakeCall)


TRAITS = Traits(reads=never, sends_out=True, untrusted=True, cites=True, offloads=True)


async def snowflake[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID | None,
    call: SnowflakeCall,
    *,
    offload: bool = True,
) -> SnowflakeResponse:
    """Checks, then the token, then the one statement; unoffloaded, a long answer is whole."""
    service = await Service.get(connection, call.service)
    auth = await Auth.for_service(connection, service.id, "api")
    prepared = check(call, service.config, auth)
    now = datetime.fromtimestamp(host.now(), UTC)
    secret = await auth.secret(connection, host.http, host.encryption, user_id, now)
    attachment = prepared.key.attach(secret, prepared.request, now)
    request = prepared.request
    sent = await send(host.http, request, attachment, prepared.timeouts, host.config.body_bytes)
    limit = host.config.response_chars if offload else sys.maxsize
    return await asyncio.to_thread(read, sent, host.config, limit)
