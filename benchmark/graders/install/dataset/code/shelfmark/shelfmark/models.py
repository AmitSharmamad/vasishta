"""What the desk takes in: a book, a member, a loan, a search."""

from enum import Enum

from pydantic import BaseModel


class Tier(str, Enum):
    standard = "standard"
    student = "student"
    senior = "senior"


class Place(str, Enum):
    title = "title"
    author = "author"
    isbn = "isbn"


class BookIn(BaseModel):
    title: str
    author: str
    isbn: str
    year: int
    tags: list[str] = []


class TagsIn(BaseModel):
    add: list[str] = []
    remove: list[str] = []


class MemberIn(BaseModel):
    name: str
    email: str
    tier: Tier = Tier.standard


class LoanIn(BaseModel):
    book_id: int
    member_id: int
    days: int = 21


class RenewIn(BaseModel):
    days: int


class SearchIn(BaseModel):
    query: str
    fields: list[Place] = [Place.title, Place.author]
    limit: int = 20
