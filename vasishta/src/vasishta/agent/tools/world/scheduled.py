"""Scheduled: the agent's timers, nearest a query in its words, or all of them."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.timer.call import Found, ScheduledCall
from vasishta.world.timer.timer import Timer

NAME = "scheduled"
DESCRIPTION = (
    "Your timers: those nearest a query in your words, or all of them by label with no query. "
    "Each with its id, label, cron line, outcome and state."
)


def always(call: BaseModel) -> bool:
    return isinstance(call, ScheduledCall)


TRAITS = Traits(reads=always, sends_out=False, untrusted=False)


async def scheduled[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: ScheduledCall
) -> list[Found]:
    if call.query is None:
        rows = await Timer.listed(connection, user_id, "", 0, call.count)
    else:
        vector = (await host.embed([call.query]))[0]
        rows = await Timer.nearest(connection, user_id, vector, call.count)
    return [row.found() for row in rows]
