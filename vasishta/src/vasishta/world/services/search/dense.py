"""The dense side: cosine distance over the stored vectors under one model, an exact scan."""

from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row

#: The score is the similarity; ties break on the service's name and the key, never on an id.
QUERY = """
    SELECT e.document_id AS id, 1 - (e.vector <=> %(vector)s::vector) AS score
    FROM world.embeddings e
    JOIN world.documents d ON d.id = e.document_id
    JOIN world.services s ON s.id = d.service_id
    WHERE e.model = %(model)s
      AND (%(service_ids)s::uuid[] IS NULL OR d.service_id = ANY(%(service_ids)s))
    ORDER BY e.vector <=> %(vector)s::vector, s.name, d.key
    LIMIT %(limit)s
"""


async def dense[Row](
    connection: AsyncConnection[Row],
    service_ids: list[UUID] | None,
    model: str,
    vector: list[float],
    limit: int,
) -> list[tuple[UUID, float]]:
    """Document ids in scope nearest to the query vector, nearest first, with the similarity."""
    values = {"service_ids": service_ids, "model": model, "vector": str(vector), "limit": limit}
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(QUERY, values)
        return [(row["id"], float(row["score"])) for row in await cursor.fetchall()]
