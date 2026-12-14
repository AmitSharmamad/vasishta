"""See: one window of the user's desktop, as words and controls, and as a picture when asked."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.computer_use.call import Screen, SeeCall
from vasishta.computer_use.window import Window
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused

NAME = "see"
DESCRIPTION = (
    "See one window of the user's desktop by its id from ps or open: its words and controls, "
    "and a picture of it with image true."
)


def always(call: BaseModel) -> bool:
    return isinstance(call, SeeCall)


TRAITS = Traits(reads=always, sends_out=False, untrusted=True)


async def see[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: SeeCall
) -> Screen:
    """The window's screen; a picture asked of a minimised window, or of a browser, refuses."""
    window = await Window.get(connection, user_id, call.window)
    if call.image and window.state == "minimised":
        message = (
            "the window is minimised: it has nothing drawn to picture; call see with image false"
        )
        raise Refused(Refusal.NOT_ALLOWED, message)
    screen = await host.desktop.send(user_id, NAME, call)
    if call.image and screen.picture is None:
        message = "pictures need the desktop app: call see with image false"
        raise Refused(Refusal.NOT_ALLOWED, message)
    return screen
