"""Redis: run one command on an installed database and report exactly what it answered."""

import asyncio
import sys
from datetime import UTC, datetime
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.databases.redis.call import RedisCall
from vasishta.world.databases.redis.checks import address, check
from vasishta.world.databases.redis.result import RedisResponse, read
from vasishta.world.databases.redis.send import send
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service

NAME = "redis"
DESCRIPTION = (
    "Run one command on an installed Redis database by name: one whose document says tool "
    "redis. Its document 'schema' holds the commands that read its keys. Ask only for the keys "
    "and fields you need: the reply is read whole. Returns reply, the command's answer, with "
    "elapsed_ms and error, Redis's own kind and message. ended is 'deadline' or 'dropped' when no "
    "answer came: the command may then have been carried out or not. A map comes as an object "
    "and a set as a list; text comes as text, other bytes as base64, and long ones and an "
    "oversized answer are kept as files. The sign-in is attached on the server; never send it."
)


def never(call: BaseModel) -> bool:
    """The command is not looked into, so every call counts as a change."""
    return not isinstance(call, RedisCall)


TRAITS = Traits(reads=never, sends_out=True, untrusted=True, cites=True, offloads=True)


async def redis[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID | None,
    call: RedisCall,
    *,
    offload: bool = True,
) -> RedisResponse:
    """Checks, then the sign-in, then the one command; unoffloaded, a long answer is whole."""
    service = await Service.get(connection, call.service)
    auth = await Auth.for_service(connection, service.id, "api")
    config, scheme = check(call, service.config, auth)
    now = datetime.fromtimestamp(host.now(), UTC)
    secret = await auth.secret(connection, host.http, host.encryption, user_id, now)
    place = address(config, scheme, secret)
    sent = await send(place, call, config.timeouts)
    limit = host.config.response_chars if offload else sys.maxsize
    return await asyncio.to_thread(read, sent, host.config, limit)
