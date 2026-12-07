"""The books on the shelves."""

from fastapi import APIRouter, HTTPException

from shelfmark import store
from shelfmark.models import BookIn, TagsIn

router = APIRouter(prefix="/books", tags=["books"])


@router.get("")
def listed(q: str = "", only_available: bool = False, limit: int = 50, offset: int = 0) -> dict:
    """The books, newest first, narrowed by words in the title or author."""
    rows = [
        book
        for book in store.books.values()
        if q.lower() in f"{book['title']} {book['author']}".lower()
        and not (only_available and store.out(book["id"]))
    ]
    rows.sort(key=lambda book: book["id"], reverse=True)
    return {"total": len(rows), "books": rows[offset : offset + limit]}


@router.post("", status_code=201)
def added(book: BookIn) -> dict:
    """Put a book on the shelves."""
    if any(held["isbn"] == book.isbn for held in store.books.values()):
        raise HTTPException(status_code=409, detail="a book with this ISBN is already held")
    return store.kept(store.books, book.model_dump())


@router.get("/{book_id}")
def one(book_id: int) -> dict:
    return {**store.found(store.books, book_id, "book"), "available": not store.out(book_id)}


@router.put("/{book_id}")
def replaced(book_id: int, book: BookIn) -> dict:
    """Write the book's record again, whole."""
    store.found(store.books, book_id, "book")
    store.books[book_id] = {"id": book_id, **book.model_dump()}
    return store.books[book_id]


@router.post("/{book_id}/tags")
def tagged(book_id: int, tags: TagsIn) -> dict:
    """Add and remove tags on one book."""
    book = store.found(store.books, book_id, "book")
    book["tags"] = sorted((set(book["tags"]) | set(tags.add)) - set(tags.remove))
    return book


@router.delete("/{book_id}", status_code=204)
def withdrawn(book_id: int) -> None:
    """Take a book off the shelves for good; one that is on loan stays."""
    store.found(store.books, book_id, "book")
    if store.out(book_id):
        raise HTTPException(status_code=409, detail="the book is on loan")
    del store.books[book_id]
