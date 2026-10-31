"""Fold: one result, or a stretch of them, hidden behind one line until unfolded."""

from vasishta.kernel.pointers import Fold, FoldCall, fold, hidden

NAME = "fold"
DESCRIPTION = (
    "Fold a result you are done with for now, by its pointer, with a reason that says what it "
    "held. Give `last` only to fold a range: every result from first to last. The fold replies "
    "with one line and the block's pointer; unfold that block to bring them back."
)

__all__ = ["DESCRIPTION", "NAME", "Fold", "FoldCall", "fold", "hidden"]
