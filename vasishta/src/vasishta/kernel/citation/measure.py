"""The measure of search for one user: how often what it showed was what a call then used."""

from typing import Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel

#: Over every chat of the user: the searches made, the clicks left, and how the two meet.
MEASURED = """
    WITH searched AS (
        SELECT count(DISTINCT (chat_id, call_id)) AS searches
        FROM agent.search_log WHERE user_id = %(user_id)s
    ), clicked AS (
        SELECT count(*) AS clicks,
               count(*) FILTER (WHERE search_call_id IS NOT NULL) AS after_search,
               count(*) FILTER (WHERE position = 1) AS first_place,
               avg(position) AS mean_position,
               count(DISTINCT (chat_id, search_call_id))
                   FILTER (WHERE search_call_id IS NOT NULL) AS followed
        FROM agent.click_log WHERE user_id = %(user_id)s
    )
    SELECT searches, clicks, after_search, first_place, mean_position, followed
    FROM searched, clicked
"""


class Measure(BaseModel):
    """The counts search is judged by: what it showed, what was used, and how the two meet."""

    model_config = {"frozen": True}

    #: Searches made, and clicks left: one per document a call cited.
    searches: int
    clicks: int
    #: Clicks on a document a search of the same chat had shown; the rest were reached another way.
    after_search: int
    #: Of those, the ones on the document shown first, and the mean place of the one used.
    first_place: int
    mean_position: float | None
    #: Searches a later call of the same chat used a hit of.
    followed: int

    @classmethod
    async def of[Row](cls, connection: AsyncConnection[Row], user_id: UUID) -> Self:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(MEASURED, {"user_id": user_id})
            row = await cursor.fetchone()
        assert row is not None
        return cls.model_validate(row)
