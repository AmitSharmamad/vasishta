"""Tell: a message into another chat, taken in before its next step."""

from vasishta.kernel.process.call import TellCall

NAME = "tell"
DESCRIPTION = (
    "Send words to another of your chats; it reads them before its next step, and one at "
    "rest wakes."
)

__all__ = ["DESCRIPTION", "NAME", "TellCall"]
