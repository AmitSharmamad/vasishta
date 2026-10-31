"""What search and fetch take, and what search answers."""

from pydantic import BaseModel, Field

from vasishta.pointers import DocumentId

#: A page of hits is at most this many; a fetch reads at most this many keys.
LIMIT_MOST = 10
KEYS_MOST = 20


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


class Hit(BaseModel):
    model_config = {"frozen": True}

    #: The document, as the model names and cites it: document#hash.
    id: DocumentId
    service: str
    key: str
    #: What search matched on, as the protocol wrote it.
    searchable: str
    score: float


class Found(BaseModel):
    """One page of a search: the hits, how many match in all, and how many per service."""

    model_config = {"frozen": True}

    query: str
    #: The scope applied: the services the call named, else the ones the query named.
    services: list[str]
    facets: dict[str, int]
    count: int
    total: int
    offset: int
    hits: list[Hit]
