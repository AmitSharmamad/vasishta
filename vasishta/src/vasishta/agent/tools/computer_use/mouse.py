"""Mouse: one move, click or scroll in a window of the user's desktop, and the window after it."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.computer_use.call import MouseCall, Screen
from vasishta.computer_use.window import Window
from vasishta.host import Host

NAME = "mouse"
DESCRIPTION = (
    "Move, click, double click, right click or scroll at a point of one window of the user's "
    "desktop. Answers the window after it, every control with its point."
)

#: What only looks: the pointer moved, or a page scrolled.
LOOKS = frozenset({"move", "scroll"})


def looks(call: BaseModel) -> bool:
    return isinstance(call, MouseCall) and call.action in LOOKS


TRAITS = Traits(reads=looks, sends_out=True, untrusted=True)


async def mouse[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: MouseCall
) -> Screen:
    await Window.worked(connection, user_id, call.window, looks=looks(call))
    return await host.desktop.send(user_id, NAME, call)
