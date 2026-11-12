"""The click log: a row per cited document per call, the judge's word on it, the world's answer."""

from datetime import datetime
from typing import Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel

from vasishta.kernel.citation.check import Document
from vasishta.kernel.citation.impressions import Seen
from vasishta.kernel.citation.judge import Judgment, Support
from vasishta.pointers import shown
from vasishta.world.services.search.call import Standing

COLUMNS = (
    "user_id, chat_id, call_id, tool, service, key, support, probability, arguments_follow, "
    "status, search_call_id, position, at"
)
WRITE = """
    INSERT INTO agent.click_log
        (user_id, chat_id, call_id, tool, service, key, support, probability, arguments_follow,
         status, search_call_id, position)
    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
"""
#: A use: the world did not refuse the call, and the judge did not say the document describes
#: something else or too little. Unjudged counts: no judge is the default, and the call ran.
USE = "(status IS NULL OR status < 400) AND support IN ('supports', 'partly', 'unjudged')"
#: Per document for one user: the chats a search showed it in, and the chats a call used it in.
#: Each counts a chat once, so a loop of retries is one use and a run of searches one showing.
STANDINGS = f"""
    WITH seen AS (
        SELECT service, key, count(DISTINCT chat_id) AS shown
        FROM agent.search_log WHERE user_id = %(user_id)s GROUP BY service, key
    ), took AS (
        SELECT service, key, count(DISTINCT chat_id) AS used
        FROM agent.click_log WHERE user_id = %(user_id)s AND {USE} GROUP BY service, key
    )
    SELECT service, key, coalesce(seen.shown, 0) AS shown, coalesce(took.used, 0) AS used
    FROM seen FULL JOIN took USING (service, key)
"""
#: The documents a user's calls rested on after a search like this one: among the clicks those
#: searches led to, each document's last, when it was a use. A search or a fetch only read it.
LIFTED = f"""
    SELECT service, key FROM (
        SELECT DISTINCT ON (k.service, k.key) k.service, k.key, ({USE}) AS held
        FROM agent.searches s
        JOIN agent.click_log k ON k.chat_id = s.chat_id AND k.search_call_id = s.call_id
        WHERE s.user_id = %(user_id)s AND s.model = %(model)s
          AND 1 - (s.vector <=> %(vector)s::vector) >= %(alike)s
          AND k.tool NOT IN ('search', 'fetch')
        ORDER BY k.service, k.key, k.at DESC
    ) latest
    WHERE held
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

    user_id: UUID
    chat_id: str
    call_id: str
    tool: str
    service: str
    key: str
    support: Support
    probability: float
    arguments_follow: float
    status: int | None
    #: The search of the chat that last showed the document before the call, and its place there.
    search_call_id: str | None = None
    position: int | None = None
    at: datetime

    @classmethod
    async def write[Row](
        cls,
        connection: AsyncConnection[Row],
        user_id: UUID,
        chat_id: str,
        call_id: str,
        tool: str,
        cited: tuple[list[Document], Judgment, int | None],
        seen: Seen | None = None,
    ) -> None:
        """One row per cited document of this call: the judge's word on it, the one status."""
        documents, judged, status = cited
        found = seen or {}
        rows = []
        for one in documents:
            told = judged.on(shown("document", one.id))
            where = found.get((one.service, one.key))
            search_call_id, position = (None, None) if where is None else where
            rows.append(
                (
                    user_id,
                    chat_id,
                    call_id,
                    tool,
                    one.service,
                    one.key,
                    told.support,
                    told.probability,
                    told.arguments_follow,
                    status,
                    search_call_id,
                    position,
                )
            )
        async with connection.cursor() as cursor:
            await cursor.executemany(WRITE, rows)

    @classmethod
    async def standings[Row](
        cls, connection: AsyncConnection[Row], user_id: UUID
    ) -> dict[tuple[str, str], Standing]:
        """Every document this user's chats were shown or went on to use, with both counts."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(STANDINGS, {"user_id": user_id})
            rows = await cursor.fetchall()
        return {
            (str(row["service"]), str(row["key"])): Standing(
                shown=int(row["shown"]), used=int(row["used"])
            )
            for row in rows
        }

    @classmethod
    async def lifted[Row](
        cls,
        connection: AsyncConnection[Row],
        user_id: UUID,
        model: str,
        alike: float,
        vector: list[float],
    ) -> set[tuple[str, str]]:
        """What this user's calls rested on after a search like the one with this vector."""
        values = {"user_id": user_id, "model": model, "alike": alike, "vector": str(vector)}
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(LIFTED, values)
            return {(str(row["service"]), str(row["key"])) for row in await cursor.fetchall()}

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
