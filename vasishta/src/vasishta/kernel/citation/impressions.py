"""The search log: each document a search showed the model, by query and position, per user."""

from datetime import datetime
from typing import Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel

COLUMNS = "user_id, chat_id, call_id, query, side, service, key, position, score, at"
WRITE = """
    INSERT INTO agent.search_log
        (user_id, chat_id, call_id, query, side, service, key, position, score)
    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
"""
#: What one search asked for, as the vector it ranked with, under the model that made the vector.
ASKED = """
    INSERT INTO agent.searches (user_id, chat_id, call_id, model, vector)
    VALUES (%s, %s, %s, %s, %s)
    ON CONFLICT DO NOTHING
"""
#: Per document, the search of one chat that last showed it: which call, and where it stood.
LATEST = """
    SELECT DISTINCT ON (service, key) service, key, call_id, position
    FROM agent.search_log
    WHERE chat_id = %(chat_id)s
      AND (service, key) IN (SELECT unnest(%(services)s::text[]), unnest(%(keys)s::text[]))
    ORDER BY service, key, at DESC, position
"""

#: What one search showed: each hit's service, key, place in the whole ranking, and score.
Shown = list[tuple[str, str, int, float]]
#: Per document by service and key: the call that last showed it, and the position it held.
Seen = dict[tuple[str, str], tuple[str, int]]


class Impression(BaseModel):
    model_config = {"frozen": True}

    user_id: UUID
    chat_id: str
    call_id: str
    query: str
    side: str
    service: str
    key: str
    position: int
    score: float
    at: datetime

    @classmethod
    async def write[Row](
        cls,
        connection: AsyncConnection[Row],
        user_id: UUID,
        chat_id: str,
        call_id: str,
        query: str,
        side: str,
        shown: Shown,
    ) -> None:
        """One row per hit the search showed, all under the one call."""
        rows = [
            (user_id, chat_id, call_id, query, side, service, key, position, score)
            for service, key, position, score in shown
        ]
        async with connection.cursor() as cursor:
            await cursor.executemany(WRITE, rows)

    @classmethod
    async def asked[Row](
        cls,
        connection: AsyncConnection[Row],
        user_id: UUID,
        chat_id: str,
        call_id: str,
        model: str,
        vector: list[float],
    ) -> None:
        """What this search asked for, kept so that a later search can find the searches like it."""
        await connection.execute(ASKED, (user_id, chat_id, call_id, model, str(vector)))

    @classmethod
    async def latest[Row](
        cls, connection: AsyncConnection[Row], chat_id: str, documents: list[tuple[str, str]]
    ) -> Seen:
        """The search of this chat that last showed each document, and where it stood there."""
        values = {
            "chat_id": chat_id,
            "services": [service for service, _ in documents],
            "keys": [key for _, key in documents],
        }
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(LATEST, values)
            rows = await cursor.fetchall()
        return {
            (str(row["service"]), str(row["key"])): (str(row["call_id"]), int(row["position"]))
            for row in rows
        }

    @classmethod
    async def of[Row](cls, connection: AsyncConnection[Row], chat_id: str) -> list[Self]:
        """Every impression of one chat, in the order the searches were made, then by place."""
        query = (
            f"SELECT {COLUMNS} FROM agent.search_log WHERE chat_id = %s "
            "ORDER BY at, call_id, position"
        )
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (chat_id,))
            return [cls.model_validate(row) for row in await cursor.fetchall()]
