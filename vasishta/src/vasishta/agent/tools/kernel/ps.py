"""Ps: the user's chats running now, each with its parent, its children and its calls."""

from vasishta.kernel.process.call import PsCall

NAME = "ps"
DESCRIPTION = "Your chats running now."

__all__ = ["DESCRIPTION", "NAME", "PsCall"]
