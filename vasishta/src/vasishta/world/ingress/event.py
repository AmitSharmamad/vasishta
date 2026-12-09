"""One event a vendor sent to a webhook, and what the outcome did with it."""

from datetime import datetime
from typing import Literal, Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel

from vasishta.pointers import prefixed

#: What the model may do while an event is handled: everything, reads only, or nothing unasked.
Mode = Literal["bypass", "auto", "manual"]
COLUMNS = "id, webhook_id, timer_id, type, payload, dedupe_key, state, error, received_at"
WRITE = f"""
    INSERT INTO world.events (webhook_id, type, payload, dedupe_key, state)
    VALUES (%s, %s, %s, %s, 'received')
    ON CONFLICT (webhook_id, timer_id, dedupe_key) DO NOTHING
    RETURNING {COLUMNS}
"""
TICK = f"""
    INSERT INTO world.events (timer_id, type, payload, dedupe_key, state)
    VALUES (%s, 'tick', %s, %s, 'received')
    ON CONFLICT (webhook_id, timer_id, dedupe_key) DO NOTHING
    RETURNING {COLUMNS}
"""
#: Whose an event is: its webhook's user, or its timer's.
OWNER = """coalesce(
    (SELECT w.user_id FROM world.webhooks w WHERE w.id = webhook_id),
    (SELECT t.user_id FROM world.timers t WHERE t.id = timer_id)
)"""
OWNED = f"SELECT {OWNER} AS user_id FROM world.events WHERE id = %s"
MINE = f"SELECT {COLUMNS} FROM world.events WHERE {prefixed()} = %s AND {OWNER} = %s"
END = f"UPDATE world.events SET state = %s, error = %s WHERE id = %s RETURNING {COLUMNS}"


class Event(BaseModel):
    model_config = {"frozen": True}

    id: UUID
    webhook_id: UUID | None
    timer_id: UUID | None
    type: str
    payload: dict[str, object]
    dedupe_key: str
    state: Literal["received", "done", "failed"]
    error: str | None
    received_at: datetime

    @classmethod
    async def write[Row](
        cls,
        connection: AsyncConnection[Row],
        webhook_id: UUID,
        kind: str,
        payload: dict[str, object],
        dedupe_key: str,
    ) -> Self | None:
        """The row as received; none when the vendor sent this event before."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(WRITE, (webhook_id, kind, Jsonb(payload), dedupe_key))
            row = await cursor.fetchone()
        return None if row is None else cls.model_validate(row)

    @classmethod
    async def for_webhook[Row](
        cls, connection: AsyncConnection[Row], webhook_id: UUID
    ) -> list[Self]:
        """The webhook's events, newest first."""
        query = (
            f"SELECT {COLUMNS} FROM world.events WHERE webhook_id = %s ORDER BY received_at DESC"
        )
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (webhook_id,))
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def tick[Row](
        cls, connection: AsyncConnection[Row], timer_id: UUID, payload: dict[str, object], at: str
    ) -> Self | None:
        """The fire as an event, keyed by its minute; none when that minute already fired."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(TICK, (timer_id, Jsonb(payload), at))
            row = await cursor.fetchone()
        return None if row is None else cls.model_validate(row)

    @classmethod
    async def for_timer[Row](cls, connection: AsyncConnection[Row], timer_id: UUID) -> list[Self]:
        """The timer's fires, newest first."""
        query = f"SELECT {COLUMNS} FROM world.events WHERE timer_id = %s ORDER BY received_at DESC"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (timer_id,))
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def mine[Row](
        cls, connection: AsyncConnection[Row], user_id: UUID, prefix: str
    ) -> Self | None:
        """The user's event by the hash the model gave; none when they have no such event."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(MINE, (prefix, user_id))
            row = await cursor.fetchone()
        return None if row is None else cls.model_validate(row)

    async def owner[Row](self, connection: AsyncConnection[Row]) -> UUID:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(OWNED, (self.id,))
            row = await cursor.fetchone()
        assert row is not None  # the event was written before its outcome runs
        return UUID(str(row["user_id"]))

    async def done[Row](self, connection: AsyncConnection[Row]) -> Self:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(END, ("done", None, self.id))
            return self.model_validate(await cursor.fetchone())

    async def failed[Row](self, connection: AsyncConnection[Row], error: str) -> Self:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(END, ("failed", error, self.id))
            return self.model_validate(await cursor.fetchone())
