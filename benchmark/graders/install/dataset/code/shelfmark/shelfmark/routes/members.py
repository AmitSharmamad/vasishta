"""The people who may borrow."""

from fastapi import APIRouter, HTTPException

from shelfmark import store
from shelfmark.models import MemberIn

router = APIRouter(prefix="/members", tags=["members"])


@router.get("")
def listed(limit: int = 50, offset: int = 0) -> dict:
    rows = sorted(store.members.values(), key=lambda member: member["name"])
    return {"total": len(rows), "members": rows[offset : offset + limit]}


@router.post("", status_code=201)
def joined(member: MemberIn) -> dict:
    """Sign a new member up."""
    return store.kept(store.members, member.model_dump(mode="json"))


@router.get("/{member_id}")
def one(member_id: int) -> dict:
    member = store.found(store.members, member_id, "member")
    held = [loan for loan in store.loans.values() if loan["member_id"] == member_id]
    return {**member, "loans": held}


@router.delete("/{member_id}", status_code=204)
def left(member_id: int) -> None:
    """Close a membership; a member with a book out stays."""
    store.found(store.members, member_id, "member")
    if any(
        loan["member_id"] == member_id and not loan["returned"] for loan in store.loans.values()
    ):
        raise HTTPException(status_code=409, detail="the member still has a book out")
    del store.members[member_id]
