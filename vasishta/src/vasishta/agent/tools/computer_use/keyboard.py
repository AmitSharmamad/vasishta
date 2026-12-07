"""Keyboard: text typed or keys pressed on the user's desktop, and the screen after it."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.computer_use.call import KeyboardCall, Screen
from vasishta.host import Host

NAME = "keyboard"
DESCRIPTION = (
    "Type text, or press special keys, on the user's open desktop, where the last click put the "
    "focus. Returns the screen after it, as mouse does. Asks the user first."
)


def never(call: BaseModel) -> bool:
    return not isinstance(call, KeyboardCall)


def always(call: BaseModel) -> bool:
    return isinstance(call, KeyboardCall)


TRAITS = Traits(reads=never, sends_out=True, untrusted=True, confirms=always)


async def keyboard[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: KeyboardCall
) -> Screen:
    del connection
    return await host.desktop.send(user_id, call)
