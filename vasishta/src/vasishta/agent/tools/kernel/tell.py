"""Tell: a message into another chat, taken in before its next step."""

from vasishta.kernel.process.call import TellCall

NAME = "tell"
DESCRIPTION = (
    "Ask, redirect or report to another of your chats, your parent or one you forked: it takes "
    "your words in before its next step, and one at rest starts again on them. A chat waiting "
    "in fork or join is woken by it."
)

__all__ = ["DESCRIPTION", "NAME", "TellCall"]
