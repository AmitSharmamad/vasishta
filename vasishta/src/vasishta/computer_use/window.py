"""One window open on a user's desktop, as the desktop page last reported it."""

from datetime import datetime
from typing import Literal, Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel

from vasishta.computer_use.call import Shown, State
from vasishta.pointers import WindowId, shown
from vasishta.world.apps.registry import HANDS_OFF
from vasishta.world.core.refusals import Refusal, Refused

COLUMNS = "id, app, shows, title, state, opened_by, opened_at"
LISTED = f"""
    SELECT {COLUMNS} FROM agent.windows WHERE user_id = %s
    ORDER BY state = 'front' DESC, opened_at
"""
KEEP = """
    INSERT INTO agent.windows (user_id, id, app, shows, title, state, opened_by)
    VALUES (%s, %s, %s, %s, %s, %s, %s)
    ON CONFLICT (user_id, id) DO UPDATE
    SET app = excluded.app, shows = excluded.shows, title = excluded.title, state = excluded.state
"""
GONE = "DELETE FROM agent.windows WHERE user_id = %s AND NOT (id = ANY(%s))"
FOUND = f"SELECT {COLUMNS} FROM agent.windows WHERE user_id = %s AND id = %s"


class Window(BaseModel):
    model_config = {"frozen": True}

    id: WindowId
    app: str
    shows: str | None
    title: str
    state: State
    opened_by: Literal["user", "agent"]
    opened_at: datetime

    @classmethod
    async def listed[Row](cls, connection: AsyncConnection[Row], user_id: UUID) -> list[Self]:
        """The user's windows, the one in front first, then as they opened."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(LISTED, (user_id,))
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def kept[Row](
        cls, connection: AsyncConnection[Row], user_id: UUID, windows: list[Shown]
    ) -> None:
        """The user's rows made the page's list: each written, every other removed."""
        async with connection.cursor() as cursor:
            for one in windows:
                values = (user_id, one.id, one.app, one.shows, one.title, one.state, one.opened_by)
                await cursor.execute(KEEP, values)
            await cursor.execute(GONE, (user_id, [one.id for one in windows]))

    @classmethod
    async def get[Row](cls, connection: AsyncConnection[Row], user_id: UUID, window: str) -> Self:
        """The user's window by the id the model gave; one not open refuses."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(FOUND, (user_id, window))
            row = await cursor.fetchone()
        if row is None:
            message = f"no window {shown('window', window)} is open: ps lists the windows open now"
            raise Refused(Refusal.MALFORMED_CALL, message)
        return cls.model_validate(row)

    @classmethod
    async def worked[Row](
        cls, connection: AsyncConnection[Row], user_id: UUID, window: str, *, looks: bool
    ) -> Self:
        """The window an act is to land in; minimised it refuses, and hands off, all but a look."""
        found = await cls.get(connection, user_id, window)
        if found.app in HANDS_OFF and not looks:
            message = f"{found.app} is the user's: open and see it, never click or type in it"
            raise Refused(Refusal.NOT_ALLOWED, message)
        if found.state == "minimised":
            message = "the window is minimised: open it by its id first"
            raise Refused(Refusal.NOT_ALLOWED, message)
        return found
