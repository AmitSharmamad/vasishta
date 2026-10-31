"""Remember: one fact or one procedure kept across chats."""

from uuid import UUID

from psycopg import AsyncConnection

from vasishta.host import Host
from vasishta.kernel.memory.call import Kept, RememberCall
from vasishta.kernel.memory.memory import Memory

NAME = "remember"
DESCRIPTION = "Keep one body across chats, as a fact or a procedure; answers its id."


async def remember[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: RememberCall
) -> Kept:
    (vector,) = await host.embed([call.body])
    kept = await Memory.write(connection, user_id, call.kind, call.body, vector)
    return Kept(id=kept.id, kind=kept.kind, body=kept.body)
