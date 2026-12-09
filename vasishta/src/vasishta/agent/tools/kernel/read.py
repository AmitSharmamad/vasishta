"""Read: a result's text as it was saved, or the table of every result of this chat."""

from vasishta.kernel.pointers import ReadCall

NAME = "read"
DESCRIPTION = (
    "Read a result's text by its pointer, or give no pointer for the table of every result of "
    "this chat and the block that hides it. An event's pointer reads what arrived. A read is the "
    "past; for a current fact, look at the world again."
)

__all__ = ["DESCRIPTION", "NAME", "ReadCall"]
