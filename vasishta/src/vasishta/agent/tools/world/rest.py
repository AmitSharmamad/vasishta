"""REST: call an installed service and report exactly what it answered, for every status."""

import sys
from uuid import UUID

from psycopg import AsyncConnection

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.rest.call import RestCall, reads
from vasishta.world.protocols.rest.checks import check
from vasishta.world.protocols.rest.credential import credential
from vasishta.world.protocols.rest.result import Response, read
from vasishta.world.protocols.rest.send import apply, build, send
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service

NAME = "rest"
DESCRIPTION = (
    "Call an installed REST service by name. Returns the response as it came, for every "
    "status: status, reason, url, elapsed_ms, headers, body. A binary, oversized or cut body "
    "is kept as a file and `file` names it. Hosts are bound and credentials attached on the "
    "server; never send a URL or a credential."
)

#: The service refused the credential it was handed.
REJECTED = frozenset({401})
TRAITS = Traits(reads=reads, sends_out=True, untrusted=True, cites=True, offloads=True)


async def rest[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID | None,
    call: RestCall,
    *,
    offload: bool = True,
) -> Response:
    """Checks, then the credential, then the one send; unoffloaded, a long text answer is whole."""
    service = await Service.get(connection, call.service)
    auth = await Auth.for_service(connection, service.id, "api")
    prepared = check(call, service.config, auth)
    request = build(host.http, prepared)
    attached = await credential(host, connection, auth, user_id, request)
    apply(request, prepared.query, attached.attachment)
    sent = await send(host.http, request, service.config.timeouts, host.config.body_bytes)
    if sent.response.status_code in REJECTED and attached.secrets:
        await sent.response.aclose()
        message = f"HTTP {sent.response.status_code}: the service rejected the credential"
        raise Refused(Refusal.CREDENTIAL_REJECTED, message)
    limit = host.config.response_chars if offload else sys.maxsize
    return read(sent, attached.secrets, host.config, limit)
