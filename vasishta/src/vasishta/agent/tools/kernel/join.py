"""Join: wait for chats to end, and have their answers."""

from vasishta.kernel.process.call import JoinCall

NAME = "join"
DESCRIPTION = (
    "Have the answers of chats you forked without waiting, or of any of your chats: waits until "
    "they end, or the first of them, or the time runs out. Answers each one's chat#, where it "
    "stands and its answer."
)

__all__ = ["DESCRIPTION", "NAME", "JoinCall"]
