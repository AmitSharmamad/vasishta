"""Unfold: a block's results brought back whole, in their own places."""

from vasishta.kernel.pointers import UnfoldCall, unfold

NAME = "unfold"
DESCRIPTION = "Bring a block's results back whole."

__all__ = ["DESCRIPTION", "NAME", "UnfoldCall", "unfold"]
