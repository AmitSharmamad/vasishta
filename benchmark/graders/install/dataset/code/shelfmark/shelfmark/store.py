"""Everything the desk knows, kept in memory."""

from datetime import date, timedelta
from itertools import count

from fastapi import HTTPException

books: dict[int, dict] = {}
members: dict[int, dict] = {}
loans: dict[int, dict] = {}
ids = count(1)


def found(table: dict[int, dict], key: int, what: str) -> dict:
    """The row, or a 404 that names what is missing."""
    if key not in table:
        raise HTTPException(status_code=404, detail=f"no {what} {key}")
    return table[key]


def kept(table: dict[int, dict], row: dict) -> dict:
    """The row stored under a new id."""
    row = {"id": next(ids), **row}
    table[row["id"]] = row
    return row


def due(days: int, start: date | None = None) -> str:
    return ((start or date.today()) + timedelta(days=days)).isoformat()


def out(book_id: int) -> bool:
    """Whether the book is on loan right now."""
    return any(loan["book_id"] == book_id and not loan["returned"] for loan in loans.values())
