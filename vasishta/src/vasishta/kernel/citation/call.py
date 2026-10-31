"""What a world call carries beside its own fields: the pointers it rests on."""

from pydantic import BaseModel, Field

from vasishta.pointers import Pointer


class Cites(BaseModel):
    #: Required, no default: a call that rests on nothing in the window says so with [].
    citations: list[Pointer] = Field(
        description="Every pointer this call rests on, kind#hash each: the document you read the "
        "operation in, document#id as search lists it; the user's message or the memory that "
        "asked for it; the results and memories it relies on. Each is read for what it names and "
        "asked a fixed question; a call on a service without its document is refused, and so is "
        "one that changes the world with no message of the user's and no memory behind it. [] "
        "when nothing in the window bears on the call.",
    )
