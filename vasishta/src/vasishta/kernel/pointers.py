"""The window's calls and folds: what read, fold, unfold and new take, and a fold as saved."""

from pydantic import BaseModel, Field

from vasishta.pointers import Block, Chat, Opened, Readable, Result, named, pointer
from vasishta.world.core.refusals import Refusal, Refused


class Fold(BaseModel):
    """One fold as saved: the stretch it hides, the block that stands for it, and the reason."""

    model_config = {"frozen": True}

    first: str
    last: str
    block: str
    reason: str


class FoldCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    first: Readable = Field(
        description="The message to fold, by its pointer; for a range, where it starts."
    )
    last: Readable | None = Field(
        default=None,
        description="Only for a range: where it ends; every result between is folded too.",
    )


class UnfoldCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    block: Block = Field(description="The block to unfold, fold#hash, as its fold replied.")


class ReadCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    pointer: Opened | None = Field(
        default=None,
        description="A message to read by its pointer, here or in a chat this one came from, or "
        "an event by its event#hash; none for the table.",
    )
    chat: Chat | None = Field(
        default=None,
        description="Another chat, chat#hash as its opening line names it, for its table.",
    )


class NewCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    brief: str = Field(
        min_length=1,
        description="What the new chat starts from: the task, where it stands, what is decided.",
    )
    pointers: list[Result] = Field(
        default_factory=list,
        description="Results of this chat the new one will need, result#hash each.",
    )


def fold(first: str, last: str | None, reason: str) -> Fold:
    """A new fold, with a fresh pointer for its block; one result when there is no last."""
    return Fold(first=first, last=first if last is None else last, block=pointer(), reason=reason)


def hidden(order: list[str], folds: list[Fold]) -> set[str]:
    """Every pointer inside a fold's stretch, by its place in the order of results."""
    gone: set[str] = set()
    for one in folds:
        start, end = sorted((order.index(one.first), order.index(one.last)))
        gone.update(order[start : end + 1])
    return gone


def unfold(order: list[str], folds: list[Fold], block: str) -> list[Fold]:
    """The folds without the named block; no such block refuses, so does one inside another."""
    kept = [one for one in folds if one.block != block]
    if len(kept) == len(folds):
        raise Refused(Refusal.MALFORMED_CALL, f"no block {named('fold', block)}")
    outer = next((one.block for one in kept if block in hidden(order, [one])), None)
    if outer is not None:
        inner, over = named("fold", block), named("fold", outer)
        message = f"block {inner} is inside block {over}; unfold that one first"
        raise Refused(Refusal.MALFORMED_CALL, message)
    return kept
