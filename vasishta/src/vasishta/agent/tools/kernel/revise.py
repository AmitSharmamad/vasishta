"""Revise: a memory changed by id, its vector made again when its body changed."""

from uuid import UUID

from psycopg import AsyncConnection

from vasishta.host import Host
from vasishta.kernel.memory.call import Kept, ReviseCall
from vasishta.kernel.memory.memory import Memory

NAME = "revise"
DESCRIPTION = (
    "Change a memory by id: its body, its kind, or whether it is your pinned rule. Only what you "
    "give changes."
)


async def revise[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: ReviseCall
) -> Kept:
    kept = await Memory.get(connection, call.id, user_id)
    vector = None
    if call.body is not None and call.body != kept.body:
        (vector,) = await host.embed([call.body])
    changed = await kept.revise(connection, call.kind, call.body, vector, pinned=call.pinned)
    return Kept(id=changed.id, kind=changed.kind, body=changed.body)
