"""Mouse: one move, click or scroll on the user's desktop, and the screen after it."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.computer_use.call import MouseCall, Screen
from vasishta.host import Host

NAME = "mouse"
DESCRIPTION = (
    "Move, click, double click, right click or scroll at a point of the user's desktop. "
    "Answers the screen after it, every control with its point. A click asks the user."
)

#: What only looks: the pointer moved, or a page scrolled.
LOOKS = frozenset({"move", "scroll"})


def looks(call: BaseModel) -> bool:
    return isinstance(call, MouseCall) and call.action in LOOKS


def clicks(call: BaseModel) -> bool:
    return not looks(call)


TRAITS = Traits(reads=looks, sends_out=True, untrusted=True, confirms=clicks)


async def mouse[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: MouseCall
) -> Screen:
    del connection
    return await host.desktop.send(user_id, call)
