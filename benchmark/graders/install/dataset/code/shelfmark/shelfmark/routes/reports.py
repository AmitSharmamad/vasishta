"""What the desk looks up: what is late, and where a book is."""

from datetime import date

from fastapi import APIRouter

from shelfmark import store
from shelfmark.models import SearchIn

router = APIRouter(tags=["reports"])


@router.get("/reports/overdue")
def overdue(as_of: str = "", min_days: int = 1) -> dict:
    """The loans late by at least some days on a date; today when no date is given."""
    day = date.fromisoformat(as_of) if as_of else date.today()
    late = [
        loan
        for loan in store.loans.values()
        if not loan["returned"] and (day - date.fromisoformat(loan["due"])).days >= min_days
    ]
    return {"as_of": day.isoformat(), "loans": late}


@router.post("/search")
def searched(search: SearchIn) -> dict:
    """Find books by words in the chosen fields. It only reads."""
    words = search.query.lower().split()
    hits = [
        book
        for book in store.books.values()
        if all(any(word in str(book[field.value]).lower() for field in search.fields) for word in words)
    ]
    return {"total": len(hits), "books": hits[: search.limit]}
