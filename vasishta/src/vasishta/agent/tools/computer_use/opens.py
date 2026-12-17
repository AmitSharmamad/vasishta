"""Open: what a pointer names, in its app's window, in the chat's own workspace of the desktop."""

from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.computer_use.call import OpenCall
from vasishta.pointers import parts

NAME = "open"
DESCRIPTION = (
    "Open what a pointer names in its window on the user's desktop, in a workspace of your own: "
    "a file, a chat, a message or result, a memory, a document, a timer, a window, or an app. "
    "Answers the window; see it, then close it when done."
)


def always(call: BaseModel) -> bool:
    return isinstance(call, OpenCall)


def apps(call: BaseModel) -> bool:
    return isinstance(call, OpenCall) and parts(call.pointer)[0] == "app"


#: What open is, as see's and close's traits say what they are; it is bound outside SIGNATURES,
#: so the gate reads only its confirms (desktop.asks), and the Manual all of it (docs/export.py).
TRAITS = Traits(reads=always, sends_out=False, untrusted=False, confirms=apps)

__all__ = ["DESCRIPTION", "NAME", "TRAITS", "OpenCall"]
