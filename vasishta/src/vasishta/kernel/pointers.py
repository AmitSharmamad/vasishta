"""The window's calls and folds: what read, fold and unfold take, and a fold as saved."""

from pydantic import BaseModel, Field

from vasishta.pointers import Block, Chat, Readable, named, pointer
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

    first: Readable
    last: Readable | None = None


class UnfoldCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    block: Block


class ReadCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    pointer: Readable | None = Field(
        default=None,
        description="Here, in the chat named, or in one that chat came from.",
    )
    chat: Chat | None = None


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
