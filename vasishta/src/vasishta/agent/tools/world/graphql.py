"""GraphQL: send one operation to an installed service and report exactly what it answered."""

import sys
from uuid import UUID

from psycopg import AsyncConnection

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.graphql.call import GraphqlCall, reads
from vasishta.world.protocols.graphql.checks import check
from vasishta.world.protocols.graphql.result import GraphqlResponse, read
from vasishta.world.protocols.rest.credential import credential
from vasishta.world.protocols.rest.send import apply, build, send
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service

NAME = "graphql"
DESCRIPTION = (
    "Call an installed GraphQL service by name: one whose document says tool graphql. Write "
    "the query from the contract: a name under types stands for that type's fields, and a type "
    "not spelled there is read with fetch, by the key 'type Name'. Ask only for the fields you "
    "need. Returns status, reason, elapsed_ms, headers, data and errors; a call can fail under "
    "status 200, so read errors. An oversized answer is kept as a file. Hosts are bound and "
    "credentials attached on the server; never send either."
)

#: The service refused the credential it was handed: by status, or by the code Apollo's servers
#: put on an error under status 200.
REJECTED = 401
CODE = "UNAUTHENTICATED"
TRAITS = Traits(reads=reads, sends_out=True, untrusted=True, cites=True, offloads=True)


async def graphql[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID | None,
    call: GraphqlCall,
    *,
    offload: bool = True,
) -> GraphqlResponse:
    """Checks, then the credential, then the one send; unoffloaded, a long answer is whole."""
    service = await Service.get(connection, call.service)
    auth = await Auth.for_service(connection, service.id, "api")
    prepared = check(call, service.config, auth)
    request = build(host.http, prepared)
    attached = await credential(host, connection, auth, user_id, request)
    apply(request, prepared.query, attached.attachment)
    sent = await send(host.http, request, service.config.timeouts, host.config.body_bytes)
    limit = host.config.response_chars if offload else sys.maxsize
    response = read(sent, attached.secrets, host.config, limit)
    rejected = response.status == REJECTED or (response.failed and response.coded(CODE))
    if rejected and attached.secrets:
        raise Refused(Refusal.CREDENTIAL_REJECTED, "the service rejected the credential")
    return response
