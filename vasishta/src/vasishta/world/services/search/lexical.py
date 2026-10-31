"""The lexical side: Postgres full-text over `searchable`, the query parsed by Postgres."""

from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row

#: Ties break on the service's name and the key, never on an id, so a rank replays anywhere.
QUERY = """
    SELECT d.id,
           ts_rank_cd(to_tsvector('english', d.searchable),
                      websearch_to_tsquery('english', %(query)s)) AS score
    FROM world.documents d JOIN world.services s ON s.id = d.service_id
    WHERE (%(service_ids)s::uuid[] IS NULL OR d.service_id = ANY(%(service_ids)s))
      AND to_tsvector('english', d.searchable) @@ websearch_to_tsquery('english', %(query)s)
    ORDER BY score DESC, s.name, d.key
    LIMIT %(limit)s
"""


async def lexical[Row](
    connection: AsyncConnection[Row], service_ids: list[UUID] | None, query: str, limit: int
) -> list[tuple[UUID, float]]:
    """Document ids in scope whose words match, best first with the rank; none when no word does."""
    values = {"service_ids": service_ids, "query": query, "limit": limit}
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(QUERY, values)
        return [(row["id"], float(row["score"])) for row in await cursor.fetchall()]
