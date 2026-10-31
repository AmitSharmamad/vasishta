"""Render: one tree of components drawn in the chat, at once."""

from uuid import UUID

from psycopg import AsyncConnection

from vasishta.host import Host
from vasishta.presentation.render import Drawn, RenderCall, drawn

NAME = "render"
DESCRIPTION = (
    "Draw one tree of components in the chat, at once: root names an element, elements maps "
    "each id to its type, its props as the component's schema says, and the ids of its children "
    "where the component takes them. Values come from results already in this conversation; a "
    "file is drawn by its path. The drawing shows where the call sits; the answer is still yours."
)


async def render[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: RenderCall
) -> Drawn:
    return drawn(call)
