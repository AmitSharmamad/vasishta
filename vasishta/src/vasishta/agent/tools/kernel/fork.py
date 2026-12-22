"""Fork: part of this chat's work goes on in a chat beside it, and its answer comes back here."""

from vasishta.kernel.process.call import ForkCall

NAME = "fork"
DESCRIPTION = (
    "Run part of the task in a chat beside this one, in a window of its own; its answer "
    "comes to this chat on its own when it ends. For work of several calls whose steps this "
    "chat will not need again."
)

__all__ = ["DESCRIPTION", "NAME", "ForkCall"]
