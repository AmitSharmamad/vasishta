"""The click log: one row per cited document per call, with the judgment and the world's answer."""

from datetime import datetime
from typing import Self

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel

from vasishta.kernel.citation.check import Document
from vasishta.kernel.citation.judge import Judgment, Support

COLUMNS = "chat_id, call_id, tool, service, key, support, probability, arguments_follow, status, at"
#: A use is a cited call the judge agreed with and the world did not refuse.
USED = """
    SELECT service, key, count(*) AS uses FROM agent.click_log
    WHERE support = 'supports' AND (status IS NULL OR status < 400)
      AND (service, key) IN (SELECT unnest(%(services)s::text[]), unnest(%(keys)s::text[]))
    GROUP BY service, key
"""
WRITE = """
    INSERT INTO agent.click_log
        (chat_id, call_id, tool, service, key, support, probability, arguments_follow, status)
    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
"""
#: The first status the world refuses with.
REFUSED = 400
#: What a tool answers when the world did not refuse and there is no status: a read, a clean run.
CLEAN = ("answered", "exit 0")


def held_up(judged: Judgment | None, outcome: str, status: int | None) -> bool:
    """Whether a click held up: the judge not against it, and the world not refusing."""
    against = judged is not None and judged.support == "does_not"
    refused = status >= REFUSED if status is not None else outcome not in CLEAN
    return not against and not refused


class Click(BaseModel):
    model_config = {"frozen": True}

    chat_id: str
    call_id: str
    tool: str
    service: str
    key: str
    support: Support
    probability: float
    arguments_follow: float
    status: int | None
    at: datetime

    @classmethod
    async def write[Row](
        cls,
        connection: AsyncConnection[Row],
        chat_id: str,
        call_id: str,
        tool: str,
        cited: tuple[list[Document], Judgment, int | None],
    ) -> None:
        """One row per cited document of this call, all with the one judgment and status."""
        documents, judged, status = cited
        rows = [
            (
                chat_id,
                call_id,
                tool,
                one.service,
                one.key,
                judged.support,
                judged.probability,
                judged.arguments_follow,
                status,
            )
            for one in documents
        ]
        async with connection.cursor() as cursor:
            await cursor.executemany(WRITE, rows)

    @classmethod
    async def used[Row](
        cls, connection: AsyncConnection[Row], documents: list[tuple[str, str]]
    ) -> dict[tuple[str, str], int]:
        """How often each document, by service and key, was cited by a call that held up."""
        values = {"services": [s for s, _ in documents], "keys": [k for _, k in documents]}
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(USED, values)
            rows = await cursor.fetchall()
        return {(str(row["service"]), str(row["key"])): int(row["uses"]) for row in rows}

    @classmethod
    async def within[Row](cls, connection: AsyncConnection[Row], chat_ids: list[str]) -> list[Self]:
        """Every cited document of every call in these chats, in the order the calls were made."""
        query = f"SELECT {COLUMNS} FROM agent.click_log WHERE chat_id = ANY(%s) ORDER BY at, key"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (chat_ids,))
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def of[Row](cls, connection: AsyncConnection[Row], chat_id: str) -> list[Self]:
        query = f"SELECT {COLUMNS} FROM agent.click_log WHERE chat_id = %s ORDER BY at, key"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (chat_id,))
            return [cls.model_validate(row) for row in await cursor.fetchall()]
