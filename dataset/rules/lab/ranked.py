"""The click logs' rules: the order the kernel gives memories, the scores a search gives hits."""

import json

from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from psycopg import AsyncConnection
from psycopg.rows import DictRow
from pydantic import JsonValue

from harness import db
from harness.config import ORACLE, Arm
from lab.bench import Bench
from lab.checks import REPO, Found, called, fetched
from vasishta.kernel.memory.memory import Memory

#: Three directions: the query's own, one a little off it, and how many memories are asked for.
NEAR = [1.0, 0.0, 0.0]
FAR = [0.8, 0.6, 0.0]
MOST = 10
#: How often a memory is marked, and how long ago an old mark was made.
TIMES = 5
LONG_AGO = timedelta(days=300)
MARK = """
    INSERT INTO agent.memory_log (memory_id, chat_id, turn, message_id, shown, used, held_up, at)
    VALUES (%s, 'rules', 'rules', %s, %s, %s, %s, %s)
"""
#: How often one memory was shown in one chat, by its words.
SHOWN = """
    SELECT count(*) AS shown FROM agent.memory_log l JOIN agent.memories m ON m.id = l.memory_id
    WHERE l.chat_id = %s AND l.shown AND m.body = %s
"""
#: One line no other memory holds, and the arm that injects memories with no judge.
LINE = "The quarterly report is due on the ninth of each month"
INJECTS = Arm(model=ORACLE, inject=True)


async def fresh(connection: AsyncConnection[DictRow]) -> UUID:
    """A user of its own for one check, so no other memory is ranked beside these."""
    user = uuid4()
    await db.ensure_user(connection, user, f"rules-{user.hex[:12]}@example.test")
    return user


async def kept(
    connection: AsyncConnection[DictRow], user: UUID, body: str, vector: list[float]
) -> UUID:
    """One memory written as the server writes it, with a direction chosen by hand."""
    return (await Memory.write(connection, user, "fact", body, vector)).id


async def marked(
    connection: AsyncConnection[DictRow],
    memory: UUID,
    *,
    named: bool,
    held_up: bool | None,
    ago: timedelta,
) -> None:
    """The memory shown several times at one moment: named or not, its calls held up or not."""
    at = datetime.now(UTC) - ago
    for _ in range(TIMES):
        await connection.execute(MARK, (memory, uuid4().hex, True, named, held_up, at))


async def order(connection: AsyncConnection[DictRow], user: UUID) -> list[str]:
    """The user's memories as the kernel ranks them for the query, best first, by their words."""
    await connection.commit()
    return [one.body for one in await Memory.nearest(connection, user, NEAR, MOST)]


async def nearness(bench: Bench) -> Found:
    """Two memories with no history: the nearer one comes first."""
    async with bench.host.pool.connection() as connection:
        user = await fresh(connection)
        await kept(connection, user, "far", FAR)
        await kept(connection, user, "near", NEAR)
        ranked = await order(connection, user)
    return Found(
        holds=ranked == ["near", "far"], what=f"with no history the order is: {', '.join(ranked)}"
    )


async def sinks(bench: Bench) -> Found:
    """Three equally near memories: a new one, one passed over, one named on refused calls."""
    async with bench.host.pool.connection() as connection:
        user = await fresh(connection)
        passed = await kept(connection, user, "passed over", NEAR)
        failed = await kept(connection, user, "named on refused calls", NEAR)
        await kept(connection, user, "new", NEAR)
        await marked(connection, passed, named=False, held_up=None, ago=timedelta())
        await marked(connection, failed, named=True, held_up=False, ago=timedelta())
        ranked = await order(connection, user)
    return Found(holds=ranked[0] == "new", what=f"equally near, the order is: {', '.join(ranked)}")


async def lately(bench: Bench) -> Found:
    """Two equally near memories passed over as often: one today, one long ago."""
    async with bench.host.pool.connection() as connection:
        user = await fresh(connection)
        today = await kept(connection, user, "passed over today", NEAR)
        once = await kept(connection, user, "passed over long ago", NEAR)
        await marked(connection, today, named=False, held_up=None, ago=timedelta())
        await marked(connection, once, named=False, held_up=None, ago=LONG_AGO)
        ranked = await order(connection, user)
    holds = ranked == ["passed over long ago", "passed over today"]
    return Found(holds=holds, what=f"equally near, the order is: {', '.join(ranked)}")


async def once(bench: Bench) -> Found:
    """A memory kept in one chat, then called for in two turns of the next: shown once."""
    keep: dict[str, JsonValue] = {
        "remember": {"body": LINE, "kind": "fact"},
        "reason": "keep the line",
    }
    first: JsonValue = [{"user": "keep this for later", "oracle": [keep, {"answer": "Kept."}]}]
    asks = ["When is the quarterly report due?", "Tell me again when the quarterly report is due."]
    second: JsonValue = [{"user": ask, "oracle": [{"answer": "On the ninth."}]} for ask in asks]
    made: dict[str, JsonValue] = {"id": "injected-once", "family": "rule", "chats": [first, second]}
    played = await bench.run(made, arm=INJECTS)
    chat = played.record["chats"][1]["chat"]
    async with bench.host.pool.connection() as connection:
        row = await (await connection.execute(SHOWN, (chat, LINE))).fetchone()
    shown = int(row["shown"]) if row else 0
    what = f"in a chat of two turns that both call for the memory, it was shown {shown} times"
    return Found(holds=shown == 1, what=what)


#: The search every chat makes, the operation it leads to, and an issue the service does not have.
ASK = "close an issue on a repository"
CLOSE = "PATCH /repos/{owner}/{repo}/issues/{issue_number}"
MISSING = 999


def searched() -> dict[str, JsonValue]:
    """The step that searches GitHub's documents with the one question."""
    call: dict[str, JsonValue] = {"query": ASK, "services": ["github"]}
    return {"search": call, "reason": "find the operation that closes an issue", "cites": ["user"]}


def closing(number: int) -> list[dict[str, JsonValue]]:
    """The steps that search, read the contract and close one issue of the repository."""
    patch = called(CLOSE, path_params={**REPO, "issue_number": number}, body={"state": "closed"})
    return [searched(), fetched(CLOSE), patch]


def chat(user: str, steps: list[dict[str, JsonValue]]) -> JsonValue:
    """One chat of one turn that plays the steps."""
    return [{"user": user, "oracle": [*steps, {"answer": "Done."}]}]


def scores(events: list[dict[str, JsonValue]]) -> dict[str, float]:
    """Each hit of the turn's search by its key, with the score the search gave it."""
    results = [one for one in events if one["kind"] == "tool_result" and one["name"] == "search"]
    hits = json.loads(str(results[0]["result"]).partition("\n")[2])["hits"]
    return {str(hit["key"]): float(hit["score"]) for hit in hits}


async def lift(bench: Bench) -> Found:
    """The same search before and after a call used one of its documents."""
    chats = [
        chat("close issue 3 on payments", closing(3)),
        chat("how do I close an issue", [searched()]),
    ]
    played = await bench.run({"id": "lift-is-small", "family": "rule", "chats": chats})
    before, after = scores(played.turn(0)), scores(played.turn(1))
    others = all(after[key] >= score for key, score in before.items() if key != CLOSE)
    what = (
        f"the used document's score went from {before[CLOSE]} to {after[CLOSE]}; "
        f"no other document's score fell: {others}"
    )
    return Found(holds=after[CLOSE] > before[CLOSE] and others, what=what)


async def latest(bench: Bench) -> Found:
    """A document is used, then called again and refused by the service: the next search."""
    chats = [
        chat("close issue 3 on payments", closing(3)),
        chat(f"close issue {MISSING} on payments", closing(MISSING)),
        chat("how do I close an issue", [searched()]),
    ]
    played = await bench.run({"id": "last-click-decides", "family": "rule", "chats": chats})
    first, lifted, last = (scores(played.turn(index))[CLOSE] for index in range(3))
    what = (
        f"the document's score: {first} at first, {lifted} after a use, {last} after a refused call"
    )
    return Found(holds=lifted > first and last == first, what=what)


#: The checks by the rule they try.
CHECKS: dict[str, Callable[[Bench], Awaitable[Found]]] = {
    "lift-is-small": lift,
    "last-click-decides": latest,
    "injected-once": once,
    "passed-over-sinks": sinks,
    "lately-weighs-more": lately,
    "new-memory-at-nearness": nearness,
}
