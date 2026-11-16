"""Fetch: read operations in full, each document's content as the protocol wrote it."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel, JsonValue, TypeAdapter

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.core.described import Document
from vasishta.world.services.search.call import FetchCall
from vasishta.world.services.search.search import read
from vasishta.world.services.service import Service

NAME = "fetch"
DESCRIPTION = (
    "Read operations of one installed service in full, by the keys search returned: "
    "the call shape with every parameter and its type, each under its document#id, the pointer "
    "you cite when you call it."
)


def reads(call: BaseModel) -> bool:
    return isinstance(call, FetchCall)


TRAITS = Traits(reads=reads, sends_out=False, untrusted=False)
#: A document's content is JSON text in the row; the model reads it as the data it is.
CONTENT = TypeAdapter[JsonValue](JsonValue)


def shown(document: Document) -> JsonValue:
    """One document as the agent reads it: its pointer first, then its content as written."""
    content = CONTENT.validate_json(document.content)
    pointer = document.model_dump(mode="json")["pointer"]
    if isinstance(content, dict):
        return {"document": pointer, **content}
    return {"document": pointer, "content": content}


async def fetch[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: FetchCall
) -> list[JsonValue]:
    service = await Service.get(connection, call.service)
    return [shown(document) for document in await read(connection, service.id, call)]
