"""Schedule: the clock tells the agent when something is due; each fire is an event."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.timer.call import Kept, ScheduleCall
from vasishta.world.timer.scheduler import arm
from vasishta.world.timer.timer import Timer, TimerConfig, words

NAME = "schedule"
DESCRIPTION = (
    "Make the clock fire on a cron line, five fields in UTC, under a label the user names; "
    "each fire notifies the user with a message, runs your code with the fire as JSON in "
    "$EVENT, or starts a new chat from the context you write. With an id, changes that timer "
    "instead. Asks the user first."
)


def never(call: BaseModel) -> bool:
    return not isinstance(call, ScheduleCall)


def always(call: BaseModel) -> bool:
    return isinstance(call, ScheduleCall)


TRAITS = Traits(reads=never, sends_out=False, untrusted=False, confirms=always)


async def schedule[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: ScheduleCall
) -> Kept:
    """The row written or revised, then its job armed on the pool."""
    config = TimerConfig(cron=call.cron, outcome=call.outcome)
    vector = (await host.embed([words(call.label, call.outcome)]))[0]
    if call.id is None:
        timer = await Timer.write(connection, user_id, call.label, config, vector)
    else:
        found = await Timer.get(connection, user_id, call.id)
        timer = await found.revise(connection, call.label, config, vector)
    arm(host, host.pool.connection, timer)
    return timer.kept()
