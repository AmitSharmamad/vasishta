"""Fold: one result, or a stretch of them, hidden behind one line until unfolded."""

from vasishta.kernel.pointers import Fold, FoldCall, fold, hidden

NAME = "fold"
DESCRIPTION = "Fold the results from first to last into one block; answers its fold#."

__all__ = ["DESCRIPTION", "NAME", "Fold", "FoldCall", "fold", "hidden"]
