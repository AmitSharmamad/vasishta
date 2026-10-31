"""Unschedule: a timer removed by its id, its job with it."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.timer.call import Kept, UnscheduleCall
from vasishta.world.timer.scheduler import disarm
from vasishta.world.timer.timer import Timer

NAME = "unschedule"
DESCRIPTION = (
    "Remove a timer by its id: no more fires, and its past fires go with it. Asks the user first."
)


def never(call: BaseModel) -> bool:
    return not isinstance(call, UnscheduleCall)


def always(call: BaseModel) -> bool:
    return isinstance(call, UnscheduleCall)


TRAITS = Traits(reads=never, sends_out=False, untrusted=False, confirms=always)


async def unschedule[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: UnscheduleCall
) -> Kept:
    timer = await Timer.get(connection, user_id, call.id)
    if timer.state == "live":
        disarm(host, timer)
    await timer.remove(connection)
    return timer.kept()
