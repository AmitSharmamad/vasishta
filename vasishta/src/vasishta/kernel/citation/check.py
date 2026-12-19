"""What a call cites, resolved: the rules the kernel keeps by shape, and the documents it names."""

from typing import Literal, Protocol, runtime_checkable
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel, ValidationError

from vasishta.pointers import prefixed
from vasishta.world.core.refusals import Refusal, Refused

#: What a pointer names, decided by the thing found, never by the pointer's kind.
Role = Literal["documentation", "ask", "result", "memory", "answer"]


@runtime_checkable
class OnService(Protocol):
    """A call on one installed service."""

    service: str


class Document(BaseModel):
    model_config = {"frozen": True}

    id: UUID
    service: str
    key: str
    content: str
    hitl: bool


class Summary(BaseModel):
    """What every document's content holds whatever its plug wrote: one line saying what it is."""

    summary: str


def summary(document: Document) -> str:
    """Its content's summary; a hand-written content with none, or not JSON, gives its key."""
    try:
        return Summary.model_validate_json(document.content).summary
    except ValidationError:
        return document.key


class Cited(BaseModel):
    """One citation as the judge reads it: the pointer, what it names, and that thing's text."""

    model_config = {"frozen": True}

    pointer: str
    role: Role
    text: str
    #: Documentation alone: the document found, with the service it belongs to.
    service: str | None = None
    document: Document | None = None


def documented(cited: list[Cited], call: object) -> None:
    """A call on a service cites a document of that service, or is refused."""
    service = call.service if isinstance(call, OnService) else None
    if not any(one.role == "documentation" and one.service == service for one in cited):
        message = (
            f"cite the document you read this {service} operation in, document#id as search "
            "lists it; none is cited"
        )
        raise Refused(Refusal.MALFORMED_CALL, message)


def asked(cited: list[Cited]) -> None:
    """A world change cites a message of the user's or a memory, or is refused."""
    if not any(one.role in ("ask", "memory") for one in cited):
        message = (
            "nothing of the user's asks for this call: cite their message or the memory that "
            "stands for it, or ask them"
        )
        raise Refused(Refusal.MALFORMED_CALL, message)


BY_ID = f"""
    SELECT d.id, s.name AS service, d.key, d.content, d.hitl
    FROM world.documents d JOIN world.services s ON s.id = d.service_id
    WHERE {prefixed("d.id")} = ANY(%s)
    ORDER BY d.key
"""


async def documents[Row](connection: AsyncConnection[Row], prefixes: list[str]) -> list[Document]:
    """The documents these ids name, as the model sees them: twelve hex characters each."""
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(BY_ID, (prefixes,))
        return [Document.model_validate(row) for row in await cursor.fetchall()]
