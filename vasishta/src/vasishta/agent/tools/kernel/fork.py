"""Fork: part of this chat's work goes on in a chat beside it, and its answer comes back here."""

from vasishta.kernel.process.call import ForkCall

NAME = "fork"
DESCRIPTION = (
    "Split off part of this task into a chat beside this one; this chat goes on. The forked "
    "chat starts from your task and the pointers you give, knows this chat as its parent, and "
    "ends with an answer for you. Several forks in one step run at once. Answers its chat#, "
    "where it stands and its answer."
)

__all__ = ["DESCRIPTION", "NAME", "ForkCall"]
