"""New: the work goes on in a fresh chat, from a brief and the pointers worth keeping."""

from vasishta.kernel.process.call import NewCall

NAME = "new"
DESCRIPTION = (
    "Start a new chat for the work, with a brief in your words and the pointers you will need. "
    "This chat ends and stays whole; the new one reads its results by pointer as its own. "
    "For a new task, or when the folds' residue outweighs the work in view."
)

__all__ = ["DESCRIPTION", "NAME", "NewCall"]
