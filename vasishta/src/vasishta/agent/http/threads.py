"""The chats the checkpointer keeps: one row per thread, named by its first message."""

from dataclasses import dataclass

from langchain_core.messages import HumanMessage
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.serde.base import SerializerProtocol
from psycopg import AsyncConnection
from psycopg.rows import dict_row

from vasishta.agent.http.events import ChatRow
from vasishta.agent.providers.langchain.agent import Graph
from vasishta.agent.providers.langchain.pointers import unstamp, words

#: One row per chat, latest activity first, paged in SQL. Both stamps come from the checkpoint
#: rows' own columns; the name comes from the messages blob of the chat's first checkpoint, the
#: only thing not in a column; the total of all chats rides every row. A null limit is no limit.
LISTED = """
WITH chats AS (
    SELECT thread_id, min(checkpoint->>'ts') AS started, max(checkpoint->>'ts') AS at
    FROM agent.checkpoints
    GROUP BY thread_id
), first_blob AS (
    SELECT DISTINCT ON (thread_id) thread_id, type, blob
    FROM agent.checkpoint_blobs
    WHERE channel = 'messages'
    ORDER BY thread_id, version
)
SELECT c.thread_id AS id, c.started, c.at, b.type, b.blob, count(*) OVER () AS total
FROM chats c LEFT JOIN first_blob b USING (thread_id)
ORDER BY c.at DESC
OFFSET %s LIMIT %s
"""


def serde(graph: Graph) -> SerializerProtocol:
    """How the graph's checkpointer wrote its blobs, so a chat's first message reads back."""
    saver = graph.checkpointer
    assert isinstance(saver, BaseCheckpointSaver)
    return saver.serde


def named(serde: SerializerProtocol, kind: str | None, blob: bytes | None) -> str:
    """The first user message of a chat, read from its first checkpoint's messages blob."""
    if kind is None or blob is None:
        return ""
    messages = serde.loads_typed((kind, blob))
    return next((unstamp(words(m.content))[1] for m in messages if isinstance(m, HumanMessage)), "")


@dataclass(frozen=True)
class Threads:
    """One page of chats and how many there are in all."""

    rows: list[ChatRow]
    total: int


async def threads[Row](
    connection: AsyncConnection[Row],
    serde: SerializerProtocol,
    offset: int = 0,
    limit: int | None = None,
) -> Threads:
    """A page of chats, latest activity first, in one query, one blob decoded per chat on it.

    Each is named by its first message, begun at its first checkpoint, placed by its last.
    """
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(LISTED, (offset, limit))
        found = await cursor.fetchall()
    rows = [
        ChatRow(
            id=row["id"],
            name=named(serde, row["type"], row["blob"]),
            at=row["at"],
            started=row["started"],
        )
        for row in found
    ]
    return Threads(rows=rows, total=found[0]["total"] if found else 0)
