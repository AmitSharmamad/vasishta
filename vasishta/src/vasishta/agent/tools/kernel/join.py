"""Join: wait for chats to end, and have their answers."""

from vasishta.kernel.process.call import JoinCall

NAME = "join"
DESCRIPTION = "Wait for your chats' answers: all, or the first with first."

__all__ = ["DESCRIPTION", "NAME", "JoinCall"]
