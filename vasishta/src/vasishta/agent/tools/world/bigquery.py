"""BigQuery: run one statement in an installed project and report exactly what it answered."""

import asyncio
import sys
from datetime import UTC, datetime
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.databases.bigquery.call import BigqueryCall
from vasishta.world.databases.bigquery.checks import check
from vasishta.world.databases.bigquery.result import BigqueryResponse, read
from vasishta.world.databases.bigquery.send import send
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service

NAME = "bigquery"
DESCRIPTION = (
    "Run one GoogleSQL statement in an installed BigQuery project by name: one whose document "
    "says tool bigquery. Its document 'schema' holds the statements that read its datasets and "
    "tables. Ask only for the columns and rows you need: BigQuery bills by the bytes a statement "
    "reads. Returns columns, rows, rowcount, elapsed_ms and error, BigQuery's own reason and "
    "message; ended is 'cap' when there were more rows than are carried, and 'deadline' or "
    "'dropped' when the rows were cut off: a change may then not have been made. Numerics, dates "
    "and times come as BigQuery's text, a timestamp as microseconds since 1970. Long bytes and "
    "an oversized answer are kept as files. The Google sign-in is attached on the server; never "
    "send it."
)


def never(call: BaseModel) -> bool:
    """The statement is not looked into, so every call counts as a change."""
    return not isinstance(call, BigqueryCall)


TRAITS = Traits(reads=never, sends_out=True, untrusted=True, cites=True, offloads=True)


async def bigquery[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID | None,
    call: BigqueryCall,
    *,
    offload: bool = True,
) -> BigqueryResponse:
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
