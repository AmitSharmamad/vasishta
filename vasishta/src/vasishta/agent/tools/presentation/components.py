"""Components: what the chat can draw, found in the agent's own words."""

from uuid import UUID

from psycopg import AsyncConnection

from vasishta.host import Host
from vasishta.presentation.catalog import CATALOG, ComponentsCall, Listing, Matches, matched

NAME = "components"
DESCRIPTION = (
    "Find what the chat can draw instead of describing it: tables, cards, charts, embedded "
    "players and documents, this chat's files. Your words match names and descriptions, the "
    "best five each whole with its props schema; no words list every name with its one line. "
    "The list does not change within a conversation. Draw with render, and only what is listed."
)


async def components[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: ComponentsCall
) -> Listing | Matches:
    return matched(CATALOG, call.query)
