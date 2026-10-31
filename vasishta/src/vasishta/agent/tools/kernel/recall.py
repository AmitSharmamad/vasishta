"""Recall: the memories nearest what the agent needs, by what they mean."""

from uuid import UUID

from psycopg import AsyncConnection

from vasishta.host import Host
from vasishta.kernel.memory.call import Found, RecallCall
from vasishta.kernel.memory.memory import Memory

NAME = "recall"
DESCRIPTION = (
    "The memories nearest your words, up to k of each kind or of one kind, best first: id, "
    "kind, body, nearness, times shown to you, times you named one."
)


async def recall[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: RecallCall
) -> list[Found]:
    (vector,) = await host.embed([call.query])
    found = await Memory.nearest(connection, user_id, vector, call.k, call.kind)
    return [
        Found(
            id=m.id,
            kind=m.kind,
            body=m.body,
            similarity=0.0 if m.similarity is None else m.similarity,
            shown=m.shown,
            used=m.used,
        )
        for m in found
    ]
