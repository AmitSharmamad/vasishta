"""Forget: a memory deleted by id, never recalled again."""

from uuid import UUID

from psycopg import AsyncConnection

from vasishta.host import Host
from vasishta.kernel.memory.call import ForgetCall, Forgotten
from vasishta.kernel.memory.memory import Memory

NAME = "forget"
DESCRIPTION = "Delete a memory by id, so it is never recalled again."


async def forget[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: ForgetCall
) -> Forgotten:
    gone = await Memory.get(connection, call.id, user_id)
    await gone.remove(connection)
    return Forgotten(id=gone.id)
