"""What a world call carries beside its own fields: the pointers it rests on."""

from pydantic import BaseModel, Field

from vasishta.pointers import KINDS, Pointer

#: The kinds a citation may name, as the model fills the field: the validator's own list.
NAMED = ", ".join(KINDS)


class Cites(BaseModel):
    #: Required, no default: a call that rests on nothing in the window says so with [].
    citations: list[Pointer] = Field(
        description="Every pointer this call rests on, each written whole as it was shown on the "
        f"thing's first line, kind#hash, where kind is one of {NAMED}: the document you read "
        "the operation in, document#…; the user#… message or the memory#… that asked for it; "
        "the result#… and memory#… it relies on. Each is read for what it names and asked a "
        "fixed question against the call. [] when nothing in the window bears on the call.",
    )
