"""Keyboard: text typed or keys pressed in a window of the user's desktop, and the window after."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.computer_use.call import KeyboardCall, Screen
from vasishta.computer_use.window import Window
from vasishta.host import Host

NAME = "keyboard"
DESCRIPTION = (
    "Type or press keys in one window of the user's desktop, where the last click in it landed; "
    "answers the window."
)


def never(call: BaseModel) -> bool:
    return not isinstance(call, KeyboardCall)


TRAITS = Traits(reads=never, sends_out=True, untrusted=True)


async def keyboard[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: KeyboardCall
) -> Screen:
    await Window.worked(connection, user_id, call.window, looks=False)
    return await host.desktop.send(user_id, NAME, call)
