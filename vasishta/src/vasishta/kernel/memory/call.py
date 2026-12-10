"""What the four memory tools take and answer; the model names a memory as memory#hash."""

from typing import Literal

from pydantic import BaseModel, Field

from vasishta.pointers import MemoryId, MemoryPointer

Kind = Literal["fact", "procedure"]


class RememberCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    body: str = Field(min_length=1, description="In the user's words.")
    kind: Kind = "fact"


class RecallCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    query: str = Field(min_length=1)
    k: int = Field(default=5, ge=1, le=50, description="Per kind.")
    kind: Kind | None = None


class ReviseCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    id: MemoryPointer
    body: str | None = Field(default=None, min_length=1)
    kind: Kind | None = None
    pinned: bool | None = Field(
        default=None,
        description="Your rule for using memory, shown every turn; one at most.",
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
