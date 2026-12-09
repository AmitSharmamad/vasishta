"""gRPC: call a method of an installed service and report exactly what it answered."""

import sys
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.grpc.call import GrpcCall
from vasishta.world.protocols.grpc.checks import check
from vasishta.world.protocols.grpc.credential import credential
from vasishta.world.protocols.grpc.result import GrpcResponse, read
from vasishta.world.protocols.grpc.send import send
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service

NAME = "grpc"
DESCRIPTION = (
    "Call a method of an installed gRPC service by name: one whose document says tool grpc. "
    "Write the message as JSON, as the contract shapes it: a name under types stands for that "
    "type's fields, and a name ending in ? may be left out. Returns status, reason, "
    "elapsed_ms, headers and body, a list of replies where the contract says many; a field "
    "left at its zero value is not in the body. Long bytes and an oversized body are kept as "
    "files. Hosts are bound and credentials attached on the server; never send either."
)

#: The service refused the credential it was handed.
REJECTED = "UNAUTHENTICATED"


def never(call: BaseModel) -> bool:
    """A method does not say whether it only reads, so every call counts as a change."""
    return not isinstance(call, GrpcCall)


TRAITS = Traits(reads=never, sends_out=True, untrusted=True, cites=True, offloads=True)


async def grpc[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID | None,
    call: GrpcCall,
    *,
    offload: bool = True,
) -> GrpcResponse:
    """Checks, then the credential, then the one send; unoffloaded, a long answer is whole."""
    service = await Service.get(connection, call.service)
    auth = await Auth.for_service(connection, service.id, "api")
    prepared = check(call, service.config, auth, service.spec)
    attached = await credential(host, connection, auth, user_id, prepared)
    cap = host.config.body_bytes
    sent = await send(prepared, attached.headers, service.config.timeouts, cap)
    limit = host.config.response_chars if offload else sys.maxsize
    response = read(sent, prepared, attached.secrets, host.config, limit)
    if response.status == REJECTED and attached.secrets:
        message = f"{REJECTED}: the service rejected the credential"
        raise Refused(Refusal.CREDENTIAL_REJECTED, message)
    return response
