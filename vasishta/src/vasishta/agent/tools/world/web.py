"""Web: the live web through the pinned engine, an installed service the model never names."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.agent.tools.world.rest import rest
from vasishta.host import Host
from vasishta.world.protocols.rest.result import Response
from vasishta.world.services.service import Service
from vasishta.world.web.call import WebCall
from vasishta.world.web.engine import pin, pinned

NAME = "web"
DESCRIPTION = (
    "Send a call to the live web through the pinned engine, as its documentation says, "
    "naming no service. With pin, changes the engine instead."
)


def reads(call: BaseModel) -> bool:
    return isinstance(call, WebCall) and not call.pin


def pins(call: BaseModel) -> bool:
    return isinstance(call, WebCall) and call.pin


TRAITS = Traits(reads=reads, sends_out=True, untrusted=True, confirms=pins, reaches=pins)


async def web[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: WebCall
) -> Response | Service:
    if call.pin:
        return await pin(connection, str(call.service))
    engine = await pinned(connection)
    return await rest(host, connection, user_id, call.through(engine.name))
