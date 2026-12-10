"""One message the user is told about one event."""

from datetime import datetime
from typing import Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel

from vasishta.world.core.refusals import Refusal, Refused

COLUMNS = "id, event_id, message, read_at"
#: Every row carries its event's arrival, so a list reads newest first and shows when,
#: its timer when a timer fired it, and for an agent outcome the chat it reported to.
WITH_EVENT = """
    SELECT n.id, n.event_id, n.message, n.read_at, e.received_at, e.timer_id,
        CASE WHEN coalesce(w.config, t.config) -> 'outcome' ->> 'kind' = 'agent'
            THEN coalesce(w.config, t.config) ->> 'chat' END AS chat
"""
#: A notification's event, and the webhook or the timer it came from.
SOURCE = """
    JOIN world.events e ON e.id = n.event_id
    LEFT JOIN world.webhooks w ON w.id = e.webhook_id
    LEFT JOIN world.timers t ON t.id = e.timer_id
"""
WRITE = f"""
    WITH n AS (
        INSERT INTO world.notifications (event_id, message) VALUES (%s, %s) RETURNING {COLUMNS}
    )
    {WITH_EVENT} FROM n {SOURCE}
"""
#: Whose a notification is: its event's webhook's user, or its timer's.
OWNED = f"""
    FROM world.notifications n {SOURCE}
    WHERE coalesce(w.user_id, t.user_id) = %s
"""
TOLD = f"{WITH_EVENT} {OWNED} ORDER BY e.received_at DESC"
UNREAD = f"{WITH_EVENT} {OWNED} AND n.read_at IS NULL ORDER BY e.received_at DESC"
READ = f"""
    WITH n AS (
        UPDATE world.notifications SET read_at = now()
        WHERE id = %s AND id IN (SELECT n.id {OWNED}) RETURNING {COLUMNS}
    )
    {WITH_EVENT} FROM n {SOURCE}
"""


class Notification(BaseModel):
    model_config = {"frozen": True}

    id: UUID
    event_id: UUID
    message: str
    read_at: datetime | None
    received_at: datetime
    timer_id: UUID | None
    chat: str | None

    @classmethod
    async def write[Row](
        cls, connection: AsyncConnection[Row], event_id: UUID, message: str
    ) -> Self:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(WRITE, (event_id, message))
            return cls.model_validate(await cursor.fetchone())

    @classmethod
    async def told[Row](cls, connection: AsyncConnection[Row], user_id: UUID) -> list[Self]:
        """Everything the user was told, read or not, newest event first."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(TOLD, (user_id,))
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def unread[Row](cls, connection: AsyncConnection[Row], user_id: UUID) -> list[Self]:
        """What the user has not read yet, newest event first."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(UNREAD, (user_id,))
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def read[Row](
        cls, connection: AsyncConnection[Row], user_id: UUID, notification_id: UUID
    ) -> Self:
        """Marked read; one that is not there, or not the user's, refuses."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(READ, (notification_id, user_id))
            row = await cursor.fetchone()
        if row is None:
            raise Refused(Refusal.MALFORMED_CALL, "no such notification")
        return cls.model_validate(row)
