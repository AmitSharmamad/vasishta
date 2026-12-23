"""Gather: chats and open windows that belong together, offered to the user side by side."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.computer_use.call import GatherCall, Gathered
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused

NAME = "gather"
DESCRIPTION = (
    "Offer the user the chats and open windows that belong together, side by side, on a desktop "
    "that wears the Earth theme. There the user can step back from the desktop and see their "
    "windows, their chats and your calls to each service from outside. "
    "You say what belongs together, never where it goes, and the user sees it "
    "when they take the offer. Use it when asked for everything on one matter; open a file first "
    "to have it among them. Answers the names of what was found."
)


def always(call: BaseModel) -> bool:
    return isinstance(call, GatherCall)


TRAITS = Traits(reads=always, sends_out=False, untrusted=False)


async def gather[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: GatherCall
) -> Gathered:
    """The names of what the desktop found; a desktop that wears another theme refuses."""
    del connection  # what stands on the desktop is the page's to say
    screen = await host.desktop.send(user_id, NAME, call)
    if screen.landed is None:
        message = "the user's desktop does not wear the Earth theme: name the pointers in words"
        raise Refused(Refusal.NOT_ALLOWED, message)
    return Gathered(found=screen.text.splitlines())
