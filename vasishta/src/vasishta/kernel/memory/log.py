"""The log: what was shown to the model at each of its calls, and what it named back."""

from collections.abc import Mapping
from datetime import datetime
from typing import Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel

from vasishta.kernel.injection.judge import CUT, UNJUDGED, Judgment
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import prefixed, short, shown

COLUMNS = (
    "memory_id, chat_id, turn, message_id, shown, used, answer, strength, outcome, held_up, at"
)
WRITE = """
    INSERT INTO agent.memory_log
        (memory_id, chat_id, turn, message_id, shown, used, answer, strength)
    VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
"""
#: The memories already in front of the model this turn: shown at an earlier call of it.
PRESENT = """
    SELECT DISTINCT memory_id FROM agent.memory_log WHERE chat_id = %s AND turn = %s AND shown
"""
#: What the gate did at each reply of one chat, as the chat reads it back: every candidate with the
#: memory as it reads now, injected ones first.
WEIGHED = """
    SELECT l.message_id, l.shown, l.used, l.answer, l.strength, l.held_up, l.at,
           m.id, m.kind, m.body, m.updated_at
    FROM agent.memory_log l JOIN agent.memories m ON m.id = l.memory_id
    WHERE l.chat_id = %s
    ORDER BY l.at, l.message_id, l.shown DESC, m.id
"""
#: A memory the model named on a reply, whose link the judge found not needed: the click failed.
NOT_NEEDED = f"""
    UPDATE agent.memory_log SET held_up = false
    WHERE chat_id = %s AND message_id = %s
      AND memory_id IN (
          SELECT id FROM agent.memories WHERE {prefixed()} = ANY(%s)
      )
"""
#: The first call that named a memory in this chat says how it went and whether it held up.
OUTCOME = f"""
    UPDATE agent.memory_log SET outcome = %s, held_up = %s
    WHERE chat_id = %s AND used AND outcome IS NULL
      AND memory_id IN (
          SELECT id FROM agent.memories WHERE {prefixed()} = ANY(%s)
      )
"""
#: Per memory per chat: how often it was shown, how often named, and when it was first shown.
TALLIES = """
    SELECT l.memory_id, l.chat_id,
           count(*) FILTER (WHERE l.shown) AS shown,
           count(*) FILTER (WHERE l.used) AS used,
           min(l.at) AS first
    FROM agent.memory_log l JOIN agent.memories m ON m.id = l.memory_id
    WHERE m.user_id = %s
    GROUP BY l.memory_id, l.chat_id ORDER BY first
"""
HEADER = (
    "Memories near what just happened: id, kind, nearness, times shown to you, times you named, "
    "calls that held up, last used, revised:"
)


#: Per reply, every candidate the gate weighed, as the chat reads it back.
Weighed = dict[str, list[dict[str, object]]]


class Log(BaseModel):
    model_config = {"frozen": True}

    memory_id: UUID
    chat_id: str
    turn: str
    message_id: str
    shown: bool
    used: bool
    #: steers, held, or unjudged: what the code did with the judge's number.
    answer: str
    strength: float | None
    outcome: str | None
    held_up: bool | None
    at: datetime

    @classmethod
    async def write[Row](
        cls,
        connection: AsyncConnection[Row],
        chat_id: str,
        turn: str,
        message_id: str,
        shown: set[UUID],
        used: set[UUID],
        judged: dict[UUID, Judgment] | None = None,
        words: Mapping[UUID, str] | None = None,
    ) -> None:
        """One row per candidate judged, shown or named at this reply; held is shown false."""
        verdicts = {} if judged is None else judged
        said = {} if words is None else words
        rows = [
            (
                memory_id,
                chat_id,
                turn,
                message_id,
                memory_id in shown,
                memory_id in used,
                said.get(memory_id, "unjudged"),
                verdicts.get(memory_id, UNJUDGED).strength,
            )
            for memory_id in sorted(shown | used | verdicts.keys())
        ]
        async with connection.cursor() as cursor:
            await cursor.executemany(WRITE, rows)

    @classmethod
    async def present[Row](
        cls, connection: AsyncConnection[Row], chat_id: str, turn: str
    ) -> set[UUID]:
        """The memories shown at an earlier call of this turn, which the model still sees."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(PRESENT, (chat_id, turn))
            return {UUID(str(row["memory_id"])) for row in await cursor.fetchall()}

    @classmethod
    async def weighed[Row](cls, connection: AsyncConnection[Row], chat_id: str) -> Weighed:
        """Per reply of the chat, every candidate the gate weighed, as the chat reads it back."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(WEIGHED, (chat_id,))
            rows = await cursor.fetchall()
        out: Weighed = {}
        for row in rows:
            out.setdefault(str(row["message_id"]), []).append(
                {
                    "id": short(UUID(str(row["id"]))),
                    "kind": row["kind"],
                    "body": row["body"],
                    "revised": row["updated_at"].date().isoformat(),
                    "answer": row["answer"],
                    "strength": row["strength"],
                    "injected": row["shown"],
                    "used": row["used"],
                    "held_up": row["held_up"],
                }
            )
        return out

    @classmethod
    async def not_needed[Row](
        cls, connection: AsyncConnection[Row], chat_id: str, message_id: str, named: list[str]
    ) -> None:
        """The judge found these memories not needed by the call that named them: no click."""
        if not named:
            return
        await connection.execute(NOT_NEEDED, (chat_id, message_id, named))

    @classmethod
    async def answered[Row](
        cls,
        connection: AsyncConnection[Row],
        chat_id: str,
        named: list[str],
        answer: str,
        *,
        held_up: bool,
    ) -> None:
        """What the call that named these memories answered, and whether it held up."""
        if not named:
            return
        await connection.execute(OUTCOME, (answer, held_up, chat_id, named))

    @classmethod
    async def of[Row](cls, connection: AsyncConnection[Row], memory_id: UUID) -> list[Self]:
        query = (
            f"SELECT {COLUMNS} FROM agent.memory_log WHERE memory_id = %s ORDER BY at, message_id"
        )
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (memory_id,))
            return [cls.model_validate(row) for row in await cursor.fetchall()]


class Tally(BaseModel):
    """One memory in one chat, as the log counts it: shown, named, and first shown when."""

    model_config = {"frozen": True}

    memory_id: UUID
    chat_id: str
    shown: int
    used: int
    first: datetime

    @classmethod
    async def of[Row](cls, connection: AsyncConnection[Row], user_id: UUID) -> list[Self]:
        """Every memory the user keeps, per chat it was shown or named in, first shown first."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(TALLIES, (user_id,))
            return [cls.model_validate(row) for row in await cursor.fetchall()]


def observation(reason: str, text: str) -> str:
    """What one result is looked up with: its call's reason, then the opening of what came back."""
    return f"{reason}\n{text[:CUT]}"


def line(memory: Memory) -> str:
    """One memory as the model reads it: id, kind, nearness, the log's counts and dates, body."""
    nearness = "in view" if memory.similarity is None else f"{memory.similarity:.2f}"
    last_used = "never" if memory.last_used_at is None else memory.last_used_at.date().isoformat()
    clicks = memory.upheld + memory.failed
    held = f"held up {memory.upheld} of {clicks}" if clicks else "no calls yet"
    standing = (
        f"shown {memory.shown}, named {memory.used}, {held}, last used {last_used}, "
        f"revised {memory.updated_at.date().isoformat()}"
    )
    return f"- {shown('memory', memory.id)} ({memory.kind}, {nearness}, {standing}): {memory.body}"


def block(found: list[Memory]) -> str:
    """The lines the model reads: one per memory, best first; nothing when nothing was found."""
    return "\n".join([HEADER, *map(line, found)]) if found else ""
