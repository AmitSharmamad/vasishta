"""Open: what a pointer names, in its app's window on the user's desktop, behind the front one."""

from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.computer_use.call import OpenCall

NAME = "open"
DESCRIPTION = (
    "Open what a pointer names in its window on the user's desktop, behind the window they use: "
    "a file, a chat, a message or result, a memory, a document, a timer, a window, or an app. "
    "Answers the window; see it, then close it when done."
)


def always(call: BaseModel) -> bool:
    return isinstance(call, OpenCall)


#: What open is, as see's and close's traits say what they are; it is bound outside SIGNATURES,
#: so the gate never reads this, and the Manual does (docs/export.py).
TRAITS = Traits(reads=always, sends_out=False, untrusted=False)

__all__ = ["DESCRIPTION", "NAME", "TRAITS", "OpenCall"]
