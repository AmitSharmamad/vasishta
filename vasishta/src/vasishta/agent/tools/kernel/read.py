"""Read: a result's text as it was saved, or the table of every result of this chat."""

from vasishta.kernel.pointers import ReadCall

NAME = "read"
DESCRIPTION = (
    "A message's or an event's text by pointer; with none, this chat's table; with chat, "
    "that chat's text or table."
)

__all__ = ["DESCRIPTION", "NAME", "ReadCall"]
