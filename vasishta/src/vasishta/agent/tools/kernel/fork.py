"""Fork: part of this chat's work goes on in a chat beside it, and its answer comes back here."""

from vasishta.kernel.process.call import ForkCall

NAME = "fork"
DESCRIPTION = "Run part of the task in a chat beside this one; answers with its answer."

__all__ = ["DESCRIPTION", "NAME", "ForkCall"]
