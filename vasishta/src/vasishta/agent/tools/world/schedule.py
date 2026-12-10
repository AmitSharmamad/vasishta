"""Schedule: the clock tells the agent when something is due; each fire is an event."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.ingress.outcome import check
from vasishta.world.timer.call import Kept, ScheduleCall
from vasishta.world.timer.scheduler import arm
from vasishta.world.timer.timer import Timer, TimerConfig, words

NAME = "schedule"
DESCRIPTION = "Fire on a cron line; asks the user first. With id, changes that timer."


def never(call: BaseModel) -> bool:
    return not isinstance(call, ScheduleCall)


def always(call: BaseModel) -> bool:
    return isinstance(call, ScheduleCall)


TRAITS = Traits(reads=never, sends_out=False, untrusted=False, confirms=always, wakes=True)


async def schedule[Row](
    host: Host,
    connection: AsyncConnection[Row],
    user_id: UUID,
    call: ScheduleCall,
    *,
    chat: str | None = None,
) -> Kept:
    """The row written or revised with the chat it was set up in, then its job armed."""
    check(call.outcome, chat)
    config = TimerConfig(cron=call.cron, outcome=call.outcome, chat=chat)
    vector = (await host.embed([words(call.label, call.outcome)]))[0]
    if call.id is None:
        timer = await Timer.write(connection, user_id, call.label, config, vector)
    else:
        found = await Timer.get(connection, user_id, call.id)
        timer = await found.revise(connection, call.label, config, vector)
    arm(host, host.pool.connection, timer)
    return timer.kept()
