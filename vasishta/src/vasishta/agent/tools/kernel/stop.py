"""Stop: chats this one forked cut where they are, with every chat forked from them."""

from vasishta.kernel.process.call import StopCall

NAME = "stop"
DESCRIPTION = (
    "Cut a chat you forked and no longer need, where it is; the chats it forked stop with it. "
    "What it already did stays done."
)

__all__ = ["DESCRIPTION", "NAME", "StopCall"]
