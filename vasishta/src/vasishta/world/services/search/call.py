"""What search and fetch take, what search answers, and what the logs say of a document."""

from collections.abc import Awaitable, Callable, Mapping
from typing import Literal

from pydantic import BaseModel, Field

from vasishta.pointers import DocumentId

#: A page of hits is at most this many; a fetch reads at most this many keys.
LIMIT_MOST = 10
KEYS_MOST = 20
#: Which side ranked a search: by meaning, by words, or the listing a bare service name asks for.
Side = Literal["dense", "lexical", "listing"]


class SearchCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    query: str = Field(min_length=1, description="What you need, in your own words.")
    services: list[str] = Field(
        default_factory=list,
        description="Installed services to search, by name, any of them; none means every one.",
    )
    offset: int = Field(default=0, ge=0, description="How many ranked hits to skip.")
    limit: int = Field(default=5, ge=1, le=LIMIT_MOST, description="How many hits, at most.")


class FetchCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service, by name.")
    keys: list[str] = Field(min_length=1, max_length=KEYS_MOST, description="Keys from hits.")


class Standing(BaseModel):
    """What the logs say of a document for one user: chats shown it, chats that then used it."""

    model_config = {"frozen": True}

    shown: int = 0
    used: int = 0


#: Per document by service and key, what each hit carries; the ranker does not know who counted.
Standings = Mapping[tuple[str, str], Standing]
#: Given a search's vector, the documents by service and key to lift for it: what the ranker asks
#: of the past, and all it knows of it.
Past = Callable[[list[float]], Awaitable[set[tuple[str, str]]]]


class Hit(BaseModel):
    model_config = {"frozen": True}

    #: The document, as the model names and cites it: document#hash.
    id: DocumentId
    service: str
    key: str
    #: What search matched on, as the protocol wrote it.
    searchable: str
    #: The side's score, lifted when the user's calls rested on it after a search like this one.
    score: float
    #: From the logs: the user's chats a search showed this document in, and those that used it.
    shown: int = 0
    used: int = 0


class Found(BaseModel):
    """One page of a search: the hits, how many match in all, and how many per service."""

    model_config = {"frozen": True}

    query: str
    side: Side
    #: The scope applied: the services the call named, else the ones the query named.
    services: list[str]
    facets: dict[str, int]
    count: int
    total: int
    offset: int
    hits: list[Hit]
    #: The query's vector, for the log to keep; none for a literal or a listing. Never sent out.
    vector: list[float] | None = Field(default=None, exclude=True)
