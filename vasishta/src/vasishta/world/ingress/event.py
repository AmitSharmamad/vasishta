"""One event a vendor sent to a webhook, and what the outcome did with it."""

from datetime import datetime
from typing import Literal, Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel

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
#: The events an agent outcome has not ended: still to go to their chat, or not yet answered there.
RECEIVED = f"""
    SELECT {COLUMNS} FROM world.events WHERE state = 'received' AND (
        webhook_id IN (SELECT id FROM world.webhooks WHERE outcome_kind = 'agent')
        OR timer_id IN (SELECT id FROM world.timers WHERE config -> 'outcome' ->> 'kind' = 'agent')
    ) ORDER BY received_at
"""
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
    async def received[Row](cls, connection: AsyncConnection[Row]) -> list[Self]:
        """Every agent outcome's event not yet ended, oldest first: a stop left them so."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(RECEIVED)
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    async def done[Row](self, connection: AsyncConnection[Row]) -> Self:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(END, ("done", None, self.id))
            return self.model_validate(await cursor.fetchone())

    async def failed[Row](self, connection: AsyncConnection[Row], error: str) -> Self:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(END, ("failed", error, self.id))
            return self.model_validate(await cursor.fetchone())
