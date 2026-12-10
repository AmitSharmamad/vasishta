"""Elasticsearch: send one request to an installed search API and report what it answered."""

import asyncio
import sys
from datetime import UTC, datetime
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.databases.elasticsearch.call import ElasticsearchCall
from vasishta.world.databases.elasticsearch.checks import check
from vasishta.world.databases.elasticsearch.result import ElasticsearchResponse, read
from vasishta.world.databases.elasticsearch.send import send
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service

NAME = "elasticsearch"
DESCRIPTION = (
    "Send one request to an installed Elasticsearch or OpenSearch by name: one whose document says "
    "tool elasticsearch. Its document 'schema' holds the requests that read its indices. Ask only "
    "for the fields and hits you need. Returns status and body, the answer as it came, an error "
    "included, with elapsed_ms; ended is 'cap' when the answer was longer than is carried, and "
    "'deadline' or 'dropped' when it was cut off: a change may then have been made. A cut or "
    "oversized answer is kept as a file. The sign-in is attached on the server; never send it."
)


def never(call: BaseModel) -> bool:
    """The request is not looked into, so every call counts as a change."""
    return not isinstance(call, ElasticsearchCall)


TRAITS = Traits(reads=never, sends_out=True, untrusted=True, cites=True, offloads=True)


async def elasticsearch[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID | None,
    call: ElasticsearchCall,
    *,
    offload: bool = True,
) -> ElasticsearchResponse:
    """Checks, then the sign-in, then the one request; unoffloaded, a long answer is whole."""
    service = await Service.get(connection, call.service)
    auth = await Auth.for_service(connection, service.id, "api")
    prepared = check(call, service.config, auth)
    now = datetime.fromtimestamp(host.now(), UTC)
    secret = await auth.secret(connection, host.http, host.encryption, user_id, now)
    attachment = prepared.scheme.attach(secret, prepared.request, now)
    cap = host.config.body_bytes
    sent = await send(host.http, prepared.request, attachment, prepared.timeouts, cap)
    limit = host.config.response_chars if offload else sys.maxsize
    return await asyncio.to_thread(read, sent, host.config, limit)
