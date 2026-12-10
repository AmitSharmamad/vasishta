"""One timer the user set up: when it fires, what a fire does, and the words it is found by."""

from datetime import datetime
from typing import Literal, Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel

from vasishta.pointers import prefixed
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.ingress.outcome import Action, Notify, Outcome
from vasishta.world.timer.call import Found, Kept

State = Literal["live", "stopped"]
COLUMNS = "id, user_id, label, state, config, created_at"
PREFIX = prefixed()
WRITE = f"""
    INSERT INTO world.timers (user_id, label, state, config, vector)
    VALUES (%s, %s, 'live', %s, %s) RETURNING {COLUMNS}
"""
REVISE = f"""
    UPDATE world.timers SET label = %s, config = %s, vector = %s WHERE id = %s RETURNING {COLUMNS}
"""
NEAREST = f"""
    SELECT {COLUMNS}, 1 - (vector <=> %(vector)s::vector) AS similarity
    FROM world.timers WHERE user_id = %(user)s ORDER BY similarity DESC LIMIT %(count)s
"""
LISTED = f"""
    SELECT {COLUMNS}, NULL::float AS similarity FROM world.timers
    WHERE user_id = %(user)s AND (%(name)s = '' OR label ILIKE '%%' || %(name)s || '%%')
    ORDER BY label OFFSET %(offset)s LIMIT %(count)s
"""
STOP = f"UPDATE world.timers SET state = 'stopped' WHERE id = %s RETURNING {COLUMNS}"


class TimerConfig(BaseModel):
    model_config = {"frozen": True}

    cron: str
    outcome: Outcome
    #: The chat the timer was set up in, where an agent outcome reports; none outside a chat.
    chat: str | None = None


def words(label: str, outcome: Outcome) -> str:
    """What the timer is found by: its label and what its fire says, runs or starts from."""
    if isinstance(outcome, Notify):
        return f"{label}\n{outcome.message}"
    if isinstance(outcome, Action):
        return f"{label}\n{outcome.code}"
    return f"{label}\n{outcome.context}"


class Timer(BaseModel):
    model_config = {"frozen": True}

    id: UUID
    user_id: UUID
    label: str
    state: State
    config: TimerConfig
    created_at: datetime
    similarity: float | None = None

    @classmethod
    async def write[Row](
        cls,
        connection: AsyncConnection[Row],
        user_id: UUID,
        label: str,
        config: TimerConfig,
        vector: list[float],
    ) -> Self:
        values = (user_id, label, Jsonb(config.model_dump(mode="json")), str(vector))
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(WRITE, values)
            return cls.model_validate(await cursor.fetchone())

    @classmethod
    async def get[Row](cls, connection: AsyncConnection[Row], user_id: UUID, prefix: str) -> Self:
        """The user's timer by the id the model gave; none, or more than one, refuses."""
        query = f"SELECT {COLUMNS} FROM world.timers WHERE user_id = %s AND {PREFIX} = %s LIMIT 2"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (user_id, prefix))
            rows = await cursor.fetchall()
        if len(rows) != 1:
            raise Refused(Refusal.MALFORMED_CALL, f"no one timer with id {prefix}")
        return cls.model_validate(rows[0])

    @classmethod
    async def by_id[Row](cls, connection: AsyncConnection[Row], timer_id: UUID) -> Self:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(f"SELECT {COLUMNS} FROM world.timers WHERE id = %s", (timer_id,))
            return cls.model_validate(await cursor.fetchone())

    @classmethod
    async def live[Row](cls, connection: AsyncConnection[Row]) -> list[Self]:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(f"SELECT {COLUMNS} FROM world.timers WHERE state = 'live'")
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def nearest[Row](
        cls, connection: AsyncConnection[Row], user_id: UUID, vector: list[float], count: int
    ) -> list[Self]:
        """The user's timers near the words, best first; an exact scan."""
        params = {"user": user_id, "vector": str(vector), "count": count}
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(NEAREST, params)
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def listed[Row](
        cls, connection: AsyncConnection[Row], user_id: UUID, name: str, offset: int, count: int
    ) -> list[Self]:
        """The user's timers whose label contains the text, by label, a page at a time."""
        params = {"user": user_id, "name": name, "offset": offset, "count": count}
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(LISTED, params)
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    async def revise[Row](
        self,
        connection: AsyncConnection[Row],
        label: str,
        config: TimerConfig,
        vector: list[float],
    ) -> Self:
        values = (label, Jsonb(config.model_dump(mode="json")), str(vector), self.id)
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(REVISE, values)
            return self.model_validate(await cursor.fetchone())

    async def stop[Row](self, connection: AsyncConnection[Row]) -> Self:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(STOP, (self.id,))
            return self.model_validate(await cursor.fetchone())

    async def remove[Row](self, connection: AsyncConnection[Row]) -> None:
        """The row and, through the key, its fires and their notifications."""
        await connection.execute("DELETE FROM world.timers WHERE id = %s", (self.id,))

    def kept(self) -> Kept:
        return Kept(
            id=self.id,
            label=self.label,
            cron=self.config.cron,
            outcome=self.config.outcome,
            state=self.state,
        )

    def found(self) -> Found:
        return Found(**self.kept().model_dump(), similarity=self.similarity)
