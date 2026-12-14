"""Close: a window the agent opened on the user's desktop; the user's own windows stay."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.computer_use.call import CloseCall, Screen
from vasishta.computer_use.window import Window
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused

NAME = "close"
DESCRIPTION = "Close a window you opened on the user's desktop; answers the screen after it."


def always(call: BaseModel) -> bool:
    return isinstance(call, CloseCall)


TRAITS = Traits(reads=always, sends_out=False, untrusted=False)


async def close[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: CloseCall
) -> Screen:
    """The screen after it; a window the user opened refuses, as it may hold their work."""
    window = await Window.get(connection, user_id, call.window)
    if window.opened_by != "agent":
        message = "the user opened this window and it may hold their work: close only yours"
        raise Refused(Refusal.NOT_ALLOWED, message)
    return await host.desktop.send(user_id, NAME, call)
