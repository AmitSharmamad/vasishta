"""Stop: chats this one forked cut where they are, with every chat forked from them."""

from vasishta.kernel.process.call import StopCall

NAME = "stop"
DESCRIPTION = "Stop chats you forked, and the chats they forked."

__all__ = ["DESCRIPTION", "NAME", "StopCall"]
