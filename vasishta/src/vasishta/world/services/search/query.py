"""What a query says: the text to rank, the installed services it names, whether it is literal."""

from dataclasses import dataclass
from typing import Self

#: A token with a quote, a leading minus, or OR makes the query literal: words, not meaning.
QUOTE = '"'
MINUS = "-"
OR = "OR"


@dataclass(frozen=True)
class Query:
    #: The tokens that name no service, in their order; empty when only names were given.
    text: str
    #: The installed services the query names, as installed, each once, in order.
    named: tuple[str, ...]
    literal: bool

    @classmethod
    def of(cls, query: str, names: set[str]) -> Self:
        """Split on whitespace; a token equal to an installed name scopes, every other ranks."""
        known = {name.lower(): name for name in names}
        tokens = query.split()
        named = dict.fromkeys(known[t.lower()] for t in tokens if t.lower() in known)
        text = " ".join(t for t in tokens if t.lower() not in known)
        literal = any(QUOTE in t or t.startswith(MINUS) or t == OR for t in tokens)
        return cls(text=text, named=tuple(named), literal=literal)
