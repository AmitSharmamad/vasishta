"""What the agent keeps between chats: one row per memory, found again by what it means."""

from datetime import datetime
from typing import Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel

from vasishta.kernel.memory.call import Kind
from vasishta.pointers import prefixed
from vasishta.world.core.refusals import Refusal, Refused

COLUMNS = "id, user_id, kind, body, pinned, created_at, updated_at"
PREFIX = prefixed()
WRITE = f"""
    INSERT INTO agent.memories (user_id, kind, body, vector) VALUES (%s, %s, %s, %s)
    RETURNING {COLUMNS}
"""
REVISE = f"""
    UPDATE agent.memories
    SET kind = COALESCE(%s, kind), body = COALESCE(%s, body),
        vector = COALESCE(%s::vector, vector), pinned = COALESCE(%s, pinned), updated_at = now()
    WHERE id = %s RETURNING {COLUMNS}
"""
#: Pinning one memory unpins the user's other, so the rule is one row at most.
UNPIN = "UPDATE agent.memories SET pinned = false WHERE user_id = %s AND pinned AND id <> %s"
#: The agent's pinned rule, with its standing.
PINNED = """
    SELECT m.id, m.user_id, m.kind, m.body, m.pinned, m.created_at, m.updated_at,
           count(*) FILTER (WHERE l.shown) AS shown,
           count(*) FILTER (WHERE l.used) AS used,
           max(l.at) FILTER (WHERE l.used) AS last_used_at
    FROM agent.memories m LEFT JOIN agent.memory_log l ON l.memory_id = m.id
    WHERE m.user_id = %s AND m.pinned
    GROUP BY m.id LIMIT 1
"""
#: Added to both sides of the use rate, so a new memory keeps its nearness.
PRIOR = 3
#: The n best of each kind: nearness weighed by how often the memory was named when shown.
NEAREST = f"""
    WITH scored AS (
        SELECT m.id, m.kind, 1 - (m.vector <=> %(vector)s::vector) AS similarity,
               count(*) FILTER (WHERE l.shown) AS shown,
               count(*) FILTER (WHERE l.used) AS used,
               max(l.at) FILTER (WHERE l.used) AS last_used_at
        FROM agent.memories m LEFT JOIN agent.memory_log l ON l.memory_id = m.id
        WHERE m.user_id = %(user_id)s AND (%(kind)s::text IS NULL OR m.kind = %(kind)s)
          AND NOT (m.id = ANY(%(skip)s::uuid[]))
        GROUP BY m.id
    ), ranked AS (
        SELECT id, similarity, shown, used, last_used_at,
               similarity * (used + {PRIOR})::float / (shown + {PRIOR}) AS score,
               row_number() OVER (
                   PARTITION BY kind
                   ORDER BY similarity * (used + {PRIOR})::float / (shown + {PRIOR}) DESC, id
               ) AS place
        FROM scored
    )
    SELECT {COLUMNS}, similarity, shown, used, last_used_at
    FROM agent.memories JOIN ranked USING (id)
    WHERE place <= %(n)s
    ORDER BY score DESC, id
"""
#: Named rows with their standing from the log, oldest revised first.
AMONG = """
    SELECT m.id, m.user_id, m.kind, m.body, m.pinned, m.created_at, m.updated_at,
           count(*) FILTER (WHERE l.shown) AS shown,
           count(*) FILTER (WHERE l.used) AS used,
           max(l.at) FILTER (WHERE l.used) AS last_used_at
    FROM agent.memories m LEFT JOIN agent.memory_log l ON l.memory_id = m.id
    WHERE m.user_id = %s AND m.id = ANY(%s)
    GROUP BY m.id ORDER BY m.updated_at, m.id
"""
#: The user's list: each memory with what the log says of it.
HELD = """
    SELECT m.id, m.user_id, m.kind, m.body, m.pinned, m.created_at, m.updated_at,
           count(*) FILTER (WHERE l.shown) AS shown,
           count(*) FILTER (WHERE l.used) AS used,
           max(l.at) FILTER (WHERE l.used) AS last_used_at
    FROM agent.memories m LEFT JOIN agent.memory_log l ON l.memory_id = m.id
    WHERE m.user_id = %s
    GROUP BY m.id ORDER BY used DESC, m.updated_at DESC
"""


class Memory(BaseModel):
    model_config = {"frozen": True}

    id: UUID
    user_id: UUID
    kind: Kind
    body: str
    #: The agent's own rule for using memory, at most one; it is shown without passing the judge.
    pinned: bool = False
    created_at: datetime
    updated_at: datetime
    #: From the log: times shown to the model, times it named it, and on the user's list the last.
    shown: int = 0
    used: int = 0
    last_used_at: datetime | None = None
    #: On a lookup only: cosine similarity to what was looked up.
    similarity: float | None = None

    @classmethod
    async def write[Row](
        cls,
        connection: AsyncConnection[Row],
        user_id: UUID,
        kind: Kind,
        body: str,
        vector: list[float],
    ) -> Self:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(WRITE, (user_id, kind, body, str(vector)))
            return cls.model_validate(await cursor.fetchone())

    @classmethod
    async def get[Row](cls, connection: AsyncConnection[Row], prefix: str, user_id: UUID) -> Self:
        """The user's one row the twelve characters name; none, or more than one, refuses."""
        query = f"SELECT {COLUMNS} FROM agent.memories WHERE user_id = %s AND {PREFIX} = %s LIMIT 2"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (user_id, prefix))
            rows = await cursor.fetchall()
        if len(rows) != 1:
            count = "no memory" if not rows else "more than one memory"
            raise Refused(Refusal.MALFORMED_CALL, f"{count} starts with {prefix}")
        return cls.model_validate(rows[0])

    @classmethod
    async def by_prefixes[Row](
        cls, connection: AsyncConnection[Row], user_id: UUID, prefixes: list[str]
    ) -> list[Self]:
        """The user's rows these twelve-character ids name; one that names nothing is left out."""
        query = f"SELECT {COLUMNS} FROM agent.memories WHERE user_id = %s AND {PREFIX} = ANY(%s)"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (user_id, prefixes))
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def nearest[Row](
        cls,
        connection: AsyncConnection[Row],
        user_id: UUID,
        vector: list[float],
        n: int,
        kind: Kind | None = None,
        skip: list[UUID] | None = None,
    ) -> list[Self]:
        """The user's n best memories of each kind, or of one kind, best first; an exact scan.

        The skipped ids, what the model already sees, are left out before the n are counted.
        """
        values = {
            "user_id": user_id,
            "vector": str(vector),
            "n": n,
            "kind": kind,
            "skip": [] if skip is None else skip,
        }
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(NEAREST, values)
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def among[Row](
        cls, connection: AsyncConnection[Row], user_id: UUID, ids: list[UUID]
    ) -> list[Self]:
        """The user's rows these ids name, with their standing from the log."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(AMONG, (user_id, ids))
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def held[Row](cls, connection: AsyncConnection[Row], user_id: UUID) -> list[Self]:
        """What the user keeps, with its use from the log: most used first, then last changed."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(HELD, (user_id,))
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    async def revise[Row](
        self,
        connection: AsyncConnection[Row],
        kind: Kind | None,
        body: str | None,
        vector: list[float] | None,
        *,
        pinned: bool | None = None,
    ) -> Self:
        """Only what is given changes; the vector comes along when the body did; pinning unpins."""
        if pinned:
            await connection.execute(UNPIN, (self.user_id, self.id))
        values = (kind, body, None if vector is None else str(vector), pinned, self.id)
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(REVISE, values)
            return self.model_validate(await cursor.fetchone())

    @classmethod
    async def rule[Row](cls, connection: AsyncConnection[Row], user_id: UUID) -> Self | None:
        """The agent's pinned rule, if it has one, with its standing."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(PINNED, (user_id,))
            row = await cursor.fetchone()
        return None if row is None else cls.model_validate(row)

    async def remove[Row](self, connection: AsyncConnection[Row]) -> None:
        await connection.execute("DELETE FROM agent.memories WHERE id = %s", (self.id,))
