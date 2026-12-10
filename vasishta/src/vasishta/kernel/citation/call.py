"""What a world call carries beside its own fields: the pointers it rests on."""

from pydantic import BaseModel

from vasishta.pointers import Pointer


class Cites(BaseModel):
    #: Required, no default: a call that rests on nothing in the window says so with [].
    citations: list[Pointer]
