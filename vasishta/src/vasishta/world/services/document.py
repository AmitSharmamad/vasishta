"""One unit of search: what is embedded, what the agent reads, and its vector under one model."""

from typing import Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel

from vasishta.pointers import prefixed
from vasishta.world.core import described
from vasishta.world.core.refusals import Refusal, Refused

COLUMNS = "id, service_id, key, searchable, content, hitl"
FOUND = f"SELECT {COLUMNS} FROM world.documents WHERE {prefixed()} = %s LIMIT 2"
WRITE = f"""
    INSERT INTO world.documents (service_id, key, searchable, content, hitl)
    VALUES (%s, %s, %s, %s, %s)
    ON CONFLICT (service_id, key)
        DO UPDATE SET searchable = EXCLUDED.searchable, content = EXCLUDED.content,
            hitl = EXCLUDED.hitl
        WHERE (world.documents.searchable, world.documents.content, world.documents.hitl)
            IS DISTINCT FROM (EXCLUDED.searchable, EXCLUDED.content, EXCLUDED.hitl)
    RETURNING {COLUMNS}
"""


class Document(BaseModel):
    model_config = {"frozen": True}

    id: UUID
    service_id: UUID
    key: str
    searchable: str
    content: str
    hitl: bool

    @classmethod
    async def replace[Row](
        cls, connection: AsyncConnection[Row], service_id: UUID, documents: list[described.Document]
    ) -> list[Self]:
        """Exactly these documents: a changed document loses its vectors, a dropped key its row."""
        changed: list[Self] = []
        async with connection.cursor(row_factory=dict_row) as cursor:
            for document in documents:
                await cursor.execute(
                    WRITE,
                    (
                        service_id,
                        document.key,
                        document.searchable,
                        document.content,
                        document.hitl,
                    ),
                )
                row = await cursor.fetchone()
                if row is not None:
                    changed.append(cls.model_validate(row))
            await cursor.execute(
                "DELETE FROM world.embeddings WHERE document_id = ANY(%s)",
                ([document.id for document in changed],),
            )
            await cursor.execute(
                "DELETE FROM world.documents WHERE service_id = %s AND NOT (key = ANY(%s))",
                (service_id, [document.key for document in documents]),
            )
        return changed

    @classmethod
    async def get[Row](cls, connection: AsyncConnection[Row], prefix: str) -> Self:
        """The one document the twelve characters name; none, or more than one, refuses."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(FOUND, (prefix,))
            rows = await cursor.fetchall()
        if len(rows) != 1:
            raise Refused(Refusal.MALFORMED_CALL, f"no one document starts with {prefix}")
        return cls.model_validate(rows[0])

    @classmethod
    async def for_service[Row](
        cls, connection: AsyncConnection[Row], service_id: UUID
    ) -> list[Self]:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(
                f"SELECT {COLUMNS} FROM world.documents WHERE service_id = %s ORDER BY key",
                (service_id,),
            )
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def unembedded[Row](
        cls, connection: AsyncConnection[Row], service_id: UUID, model: str
    ) -> list[Self]:
        """The service's documents with no vector under this model."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(
                f"SELECT {COLUMNS} FROM world.documents d WHERE d.service_id = %s AND NOT EXISTS"
                " (SELECT 1 FROM world.embeddings e WHERE e.document_id = d.id AND e.model = %s)"
                " ORDER BY key",
                (service_id, model),
            )
            return [cls.model_validate(row) for row in await cursor.fetchall()]


class Embedding(BaseModel):
    model_config = {"frozen": True}

    document_id: UUID
    model: str
    vector: list[float]

    @classmethod
    async def write[Row](cls, connection: AsyncConnection[Row], embeddings: list[Self]) -> None:
        async with connection.cursor() as cursor:
            await cursor.executemany(
                "INSERT INTO world.embeddings (document_id, model, vector) VALUES (%s, %s, %s)"
                " ON CONFLICT (document_id, model) DO UPDATE SET vector = EXCLUDED.vector",
                [(e.document_id, e.model, str(e.vector)) for e in embeddings],
            )
