"""What the four memory tools take and answer; the model names a memory as memory#hash."""

from typing import Literal

from pydantic import BaseModel, Field

from vasishta.pointers import MemoryId, MemoryPointer

Kind = Literal["fact", "procedure"]


class RememberCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    body: str = Field(min_length=1, description="The one thing to keep, in the user's words.")
    kind: Kind = Field(default="fact", description="A fact is data; a procedure is a how-to.")


class RecallCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    query: str = Field(min_length=1, description="What you need, in your own words.")
    k: int = Field(default=5, ge=1, le=50, description="How many of each kind, at most.")
    kind: Kind | None = Field(default=None, description="Only this kind; both when not given.")


class ReviseCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    id: MemoryPointer
    body: str | None = Field(default=None, min_length=1)
    kind: Kind | None = None
    pinned: bool | None = Field(
        default=None,
        description="True makes this memory your rule for using memory, shown to you at every "
        "turn's first call without the judge; one at most, so pinning this unpins the other. "
        "False lets it go.",
    )


class ForgetCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    id: MemoryPointer


class Kept(BaseModel):
    model_config = {"frozen": True}

    id: MemoryId
    kind: Kind
    body: str


class Found(BaseModel):
    model_config = {"frozen": True}

    id: MemoryId
    kind: Kind
    body: str
    #: Cosine similarity to the query; how often the model was shown it; how often it named it.
    similarity: float
    shown: int
    used: int


class Forgotten(BaseModel):
    model_config = {"frozen": True}

    id: MemoryId
