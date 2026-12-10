"""Ps: the user's chats running now, each with its parent, its children and its calls."""

from vasishta.kernel.process.call import PsCall

NAME = "ps"
DESCRIPTION = (
    "See which of your chats are running now: each one's chat#, whether it is this one, the "
    "chat it was forked from, the chats it forked, what it was asked and its calls still running."
)

__all__ = ["DESCRIPTION", "NAME", "PsCall"]
