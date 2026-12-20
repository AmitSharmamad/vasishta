"""MongoDB: run one command on an installed database and report exactly what it answered."""

import asyncio
import sys
from datetime import UTC, datetime
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.databases.mongodb.call import MongodbCall
from vasishta.world.databases.mongodb.checks import address, check
from vasishta.world.databases.mongodb.result import MongodbResponse, read
from vasishta.world.databases.mongodb.send import send
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service

NAME = "mongodb"
DESCRIPTION = (
    "Run one database command on an installed MongoDB database by name: one whose document says "
    "tool mongodb. Its document 'schema' holds the commands that read its collections. Ask only "
    "for the fields and documents you need. Returns documents for find, aggregate and the lists, "
    "and body, the reply, for the rest; with elapsed_ms and error, the database's own code and "
    "message: a write can fail under ok 1, and one that ran out of time may have been made in "
    "part. ended is 'cap' when there were more documents than are carried, and 'deadline' or "
    "'dropped' when they were cut off. Values come in relaxed Extended JSON. Long bytes and an "
    "oversized answer are kept as files. The connection string is attached on the server; never "
    "send it."
)


def never(call: BaseModel) -> bool:
    """The command is not looked into, so every call counts as a change."""
    return not isinstance(call, MongodbCall)


TRAITS = Traits(reads=never, sends_out=True, untrusted=True, cites=True, offloads=True)


async def mongodb[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID | None,
    call: MongodbCall,
    *,
    offload: bool = True,
) -> MongodbResponse:
    """Checks, then the string, then the one command; unoffloaded, a long answer is whole."""
    service = await Service.get(connection, call.service)
    auth = await Auth.for_service(connection, service.id, "api")
    config, scheme = check(call, service.config, auth)
    now = datetime.fromtimestamp(host.now(), UTC)
    secret = await auth.secret(connection, host.http, host.encryption, user_id, now)
    place = address(secret, scheme.allowed_hosts, call.database)
    sent = await send(place, call, config.timeouts, host.config.body_bytes)
    limit = host.config.response_chars if offload else sys.maxsize
    return await asyncio.to_thread(read, sent, host.config, limit)
