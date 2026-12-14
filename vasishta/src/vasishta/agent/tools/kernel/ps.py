"""Ps: the user's chats running now, each with its parent, children and calls; then the windows."""

from vasishta.kernel.process.call import PsCall

NAME = "ps"
DESCRIPTION = "Your chats running now, and the windows open on the user's desktop."

__all__ = ["DESCRIPTION", "NAME", "PsCall"]
