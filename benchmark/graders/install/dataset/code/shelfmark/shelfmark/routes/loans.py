"""Who has which book, and until when."""

from datetime import date

from fastapi import APIRouter, HTTPException

from shelfmark import store
from shelfmark.models import LoanIn, RenewIn

router = APIRouter(prefix="/loans", tags=["loans"])


@router.get("")
def listed(member_id: int = 0, only_overdue: bool = False) -> dict:
    """The loans still out; a member id of 0 means every member's."""
    today = date.today().isoformat()
    rows = [
        loan
        for loan in store.loans.values()
        if not loan["returned"]
        and member_id in (0, loan["member_id"])
        and not (only_overdue and loan["due"] >= today)
    ]
    return {"loans": rows}


@router.post("", status_code=201)
def lent(loan: LoanIn) -> dict:
    """Lend a book to a member."""
    store.found(store.books, loan.book_id, "book")
    store.found(store.members, loan.member_id, "member")
    if store.out(loan.book_id):
        raise HTTPException(status_code=409, detail="the book is already on loan")
    row = {
        "book_id": loan.book_id,
        "member_id": loan.member_id,
        "due": store.due(loan.days),
        "returned": False,
    }
    return store.kept(store.loans, row)


@router.post("/{loan_id}/return")
def returned(loan_id: int) -> dict:
    """Take the book back."""
    loan = store.found(store.loans, loan_id, "loan")
    loan["returned"] = True
    return loan


@router.post("/{loan_id}/renew")
def renewed(loan_id: int, renewal: RenewIn) -> dict:
    """Push the due date out by some days, counted from today."""
    loan = store.found(store.loans, loan_id, "loan")
    if loan["returned"]:
        raise HTTPException(status_code=409, detail="the book is already back")
    loan["due"] = store.due(renewal.days)
    return loan
