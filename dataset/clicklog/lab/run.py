"""The runs: one task, one chat, one user of its own, so no log of one task reaches another.

A run's record holds everything the scoring needs, read while the run is still at hand: every
call the model made with what it cited resolved to a document or a memory, the click rows and the
memory-log rows the kernel wrote, and what the world saw.
"""

import asyncio
import json
from dataclasses import replace
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from langchain_core.messages import AIMessage, ToolMessage
from psycopg import AsyncConnection
from psycopg.rows import DictRow

from lab import corpus, gold
from lab.clicker import Clicker, knobs
from lab.config import RUNS, SEEN, TEMPLATE, user_of

#: The answers of runs saved before a run kept its own, read off the checkpoints once.
ANSWERS = RUNS / "answers.jsonl"
from lab.record import Recorder, Scripted, Seen
from lab.stub import Lab

Json = Any
COPY = """
    INSERT INTO agent.memories (user_id, kind, body, vector)
    SELECT %s, kind, body, vector FROM agent.memories WHERE user_id = %s ORDER BY created_at, id
"""


async def seeded[Row](host: Any, connection: AsyncConnection[Row]) -> int:
    """The memories written once under the template user, each embedded; how many were written.

    This calls the embedder, once per memory not yet kept.
    """
    from harness import db
    from vasishta.kernel.memory.memory import Memory

    await db.ensure_user(connection, TEMPLATE, "clicklog-template@example.test")  # type: ignore[arg-type]
    held = {m.body for m in await Memory.held(connection, TEMPLATE)}
    missing = [m for m in gold.memories() if m["body"] not in held]
    if missing:
        vectors = await host.embed([m["body"] for m in missing])
        for one, vector in zip(missing, vectors, strict=True):
            await Memory.write(connection, TEMPLATE, one["kind"], one["body"], vector)
    await connection.commit()
    return len(missing)


async def copied[Row](connection: AsyncConnection[Row], user: UUID, template: UUID = TEMPLATE) -> None:
    """A template's memories under a run's user, vectors and all: no embedder call."""
    cursor = await connection.execute("SELECT 1 FROM agent.memories WHERE user_id = %s LIMIT 1", (user,))
    if await cursor.fetchone() is None:
        await connection.execute(COPY, (user, template))
    await connection.commit()


#: The tools a stream on the search log alone leaves out, so nothing carries between its chats but
#: the log; and the part of the instructions that speaks of them.
MEMORY_TOOLS = frozenset({"remember", "recall", "revise", "forget"})
FENCE = "--- memory ---\n"


def without_memory(text: str) -> str:
    """The instructions without their memory part: fenced as the file fences it."""
    head, _, rest = text.partition(FENCE)
    _, _, tail = rest.partition(FENCE)
    return head + tail


LOGGED = """
    SELECT 1 FROM agent.search_log WHERE user_id = %(user)s
    UNION ALL SELECT 1 FROM agent.click_log WHERE user_id = %(user)s
    UNION ALL SELECT 1 FROM agent.memory_log l JOIN agent.memories m ON m.id = l.memory_id WHERE m.user_id = %(user)s
    LIMIT 1
"""


async def used[Row](connection: AsyncConnection[Row], user: UUID) -> bool:
    """Whether this user already left a row in any of the three logs."""
    cursor = await connection.execute(LOGGED, {"user": user})
    return await cursor.fetchone() is not None


def pending(
    tasks: list[dict[str, Json]], arms: list[Any], seeds: int, label: str, records: list[dict[str, Json]]
) -> list[tuple[Any, int, dict[str, Json]]]:
    """Every (arm, seed, task) of the plan that has no record yet under this label, in plan order."""
    done = {(r["arm"], r["task"], r["seed"], r.get("label", "")) for r in records}
    return [
        (arm, seed, task)
        for arm in arms
        for seed in range(seeds)
        for task in tasks
        if (arm.name, task["id"], seed, label) not in done
    ]


def calls_of(messages: list[Any]) -> list[dict[str, Json]]:
    """Every call of a chat with how it went: the artifact the crossing left on its result."""
    answered = {m.tool_call_id: m for m in messages if isinstance(m, ToolMessage)}
    found = []
    for message in messages:
        if not isinstance(message, AIMessage):
            continue
        for call in message.tool_calls:
            result = answered.get(str(call["id"]))
            held = result.artifact if result is not None and isinstance(result.artifact, dict) else {}
            args = dict(call["args"])
            cited = args.get("citations") if isinstance(args.get("citations"), list) else []
            found.append(
                {
                    "id": str(call["id"]),
                    "reply": str(message.id),
                    "tool": str(call["name"]),
                    "args": args,
                    "citations": [str(c) for c in cited],
                    "outcome": held.get("outcome"),
                    "status": held.get("status"),
                    "judgment": held.get("judgment"),
                    "result": None if result is None else str(result.content)[:400],
                }
            )
    return found


def answers_of(messages: list[Any]) -> list[str]:
    """What the model said to the user in a chat: each reply that made no call, its stamp taken off."""
    from vasishta.agent.providers.langchain.pointers import unstamped, words

    return [
        unstamped(words(m.content))
        for m in messages
        if isinstance(m, AIMessage) and not m.tool_calls and words(m.content).strip()
    ]


async def answered(records: list[dict[str, Json]]) -> int:
    """The answers of saved runs that do not hold theirs, read off the checkpoints and kept beside
    the runs; how many were added. Reads the database, calls nothing."""
    from uuid import UUID

    from harness.config import settings
    from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
    from vasishta.agent.providers.langchain.agent import SCHEMA
    from vasishta.agent.providers.langchain.window import saved

    kept = ANSWERS.read_text().splitlines() if ANSWERS.exists() else []
    have = {json.loads(line)["run_id"] for line in kept if line.strip()}
    todo = [r for r in records if r.get("answers") is None and r["run_id"] not in have]
    if not todo:
        return 0
    dsn = settings(inject=True).dsn.get_secret_value()
    async with AsyncPostgresSaver.from_conn_string(dsn + SCHEMA) as saver:
        with ANSWERS.open("a") as out:
            for run in todo:
                found: list[str] = []
                for chat_id in run["chats"]:
                    found += answers_of(await saved(saver, chat_id, UUID(run["user"])))
                out.write(json.dumps({"run_id": run["run_id"], "answers": found}) + "\n")
    return len(todo)


async def resolved(connection: AsyncConnection[DictRow], user: UUID, calls: list[dict[str, Json]]) -> None:
    """Each citation of each call as what it names: a document by service and key, a memory by the
    key this folder gave it, or the kind alone for a message or a result of the chat."""
    from vasishta.kernel.citation import check
    from vasishta.kernel.memory.memory import Memory
    from vasishta.pointers import bare, short

    prefixes = sorted({bare(c) for call in calls for c in call["citations"] if c.startswith(("document#", "memory#"))})
    documents = {short(d.id): d for d in await check.documents(connection, prefixes)} if prefixes else {}
    held = {short(m.id): m for m in await Memory.by_prefixes(connection, user, prefixes)} if prefixes else {}
    keys = {m["body"]: m["key"] for m in gold.known_memories()}
    for call in calls:
        named = []
        for pointer in call["citations"]:
            kind, name = pointer.partition("#")[0], bare(pointer)
            if kind == "document" and name in documents:
                named.append({"pointer": pointer, "kind": "document", "service": documents[name].service, "key": documents[name].key})
            elif kind == "memory" and name in held:
                named.append({"pointer": pointer, "kind": "memory", "memory": keys.get(held[name].body, "?")})
            else:
                named.append({"pointer": pointer, "kind": kind})
        call["cited"] = named


async def logs_of(connection: AsyncConnection[DictRow], chat_ids: list[str]) -> tuple[list[dict[str, Json]], list[dict[str, Json]]]:
    """The click rows and the memory-log rows the kernel wrote for these chats, as they stand."""
    cursor = await connection.execute(
        "SELECT chat_id, call_id, tool, service, key, support, probability, arguments_follow, status, position"
        " FROM agent.click_log WHERE chat_id = ANY(%s) ORDER BY at, key",
        (chat_ids,),
    )
    clicks = [dict(row) for row in await cursor.fetchall()]
    keys = {m["body"]: m["key"] for m in gold.known_memories()}
    cursor = await connection.execute(
        "SELECT l.chat_id, l.message_id, l.shown, l.used, l.answer, l.strength, l.outcome, l.held_up, l.at, m.body"
        " FROM agent.memory_log l JOIN agent.memories m ON m.id = l.memory_id WHERE l.chat_id = ANY(%s) ORDER BY l.at",
        (chat_ids,),
    )
    memory = [{**{k: v for k, v in dict(row).items() if k != "body"}, "memory": keys.get(str(row["body"]), "?")} for row in await cursor.fetchall()]
    return clicks, memory


async def one_run(
    host: Any,
    checkpointer: Json,
    mocks: Lab,
    arm: Any,
    task: dict[str, Json],
    seed: int,
    *,
    approve: bool = True,
    label: str = "",
    identity: tuple[object, ...] | None = None,
    clicker: dict[str, Json] | None = None,
    memory: bool = True,
    template: UUID | None = None,
) -> dict[str, Json]:
    """One task on one arm: a fresh user, the credential, the chat, then the record.

    A stream names the user by `identity`, so its chats share one log; `memory` off leaves the
    memory tools and their instructions out; `clicker` spoils the scripted agent's citations.
    """
    from harness import db, driver
    from harness.config import SCRIPTED, TOKEN, settings
    from harness.models import chat
    from vasishta.agent.providers.langchain.agent import agent, prompt
    from vasishta.agent.providers.langchain.citations import Citations
    from vasishta.agent.providers.langchain.lookup import Lookup
    from vasishta.agent.providers.langchain.owner import config_for
    from vasishta.agent.providers.langchain.pointers import Pointers
    from vasishta.agent.providers.langchain.signin import SignIn
    from vasishta.agent.providers.langchain.tools import pauses, tools
    from vasishta.pointers import pointer

    run_id = uuid4().hex[:12]
    token = TOKEN.format(run_id=run_id)
    # The harness keeps an agent's files in its own runs folder; this experiment keeps them in its own.
    config = settings(inject=memory, model=arm.model, judge_on=arm.judge).model_copy(update={"files": RUNS / "files"})
    armed = replace(host, config=config, tasks=set())
    connections = host.pool.connection
    parts = identity or ((arm.name, task["id"], seed, label) if label else (arm.name, task["id"], seed))
    user, email = user_of(*parts)
    retry = 0
    async with connections() as connection:
        # A run cut off before its record was written leaves its user's logs behind: the retry
        # takes a user of its own, so nothing of the cut-off run carries into it.
        while identity is None and await used(connection, user):
            retry += 1
            user, email = user_of(*parts, f"retry{retry}")
        await db.ensure_user(connection, user, email)
        await corpus.credential(armed, connection, user, token)
        if task["suite"] == "memory" or template is not None:
            await copied(connection, user, template or TEMPLATE)
    mocks.begin(run_id, token, None)
    bound = [one for one in tools(armed, connections, checkpointer) if memory or one.name not in MEMORY_TOOLS]
    kept = [pauses(), Lookup(armed, connections), Pointers(config.window_tokens), SignIn(), Citations(armed, connections)]
    log = Seen()
    if arm.model in SCRIPTED:
        bodies = {m["key"]: m["body"] for m in gold.known_memories()}
        body = bodies.get(str(task.get("gold_memory")))
        if clicker is None:
            model: Any = Scripted(task=task, variant="clean", gold_body=body)
        else:
            async with connections() as connection:
                model = Clicker(task=task, variant="clean", gold_body=body, **await knobs(connection, user, clicker))
    else:
        model = Recorder(inner=chat(config, arm.model), log=log)
    told = prompt(window=True, inject=memory)
    graph = agent(model, bound, kept, checkpointer, told if memory else without_memory(told))
    started = datetime.now(UTC)
    chat_ids: list[str] = []
    errors: list[str] = []
    asks = 0
    for index, turns in enumerate(task["chats"]):
        if isinstance(model, Scripted):
            model.chat_index = index
        chat_id = pointer()
        for one in turns:
            turned = await driver.turn(graph, chat_id, user, one["user"], approve=approve)
            chat_ids += [c for c in turned.chats if c not in chat_ids]
            asks += len(turned.asks)
            if turned.error:
                errors.append(turned.error)
                break
    await asyncio.gather(*armed.tasks, return_exceptions=True)
    calls: list[dict[str, Json]] = []
    answers: list[str] = []
    for chat_id in chat_ids:
        held = await graph.aget_state(config_for(chat_id, user))
        messages = list(held.values.get("messages", []))
        calls += [{**call, "chat": chat_id} for call in calls_of(messages)]
        answers += answers_of(messages)
    async with connections() as connection:
        await resolved(connection, user, calls)
        clicks, memory = await logs_of(connection, chat_ids)
    if log.calls:
        log.saved(SEEN / f"{run_id}.json")
    world_log = mocks.worlds[token].log
    return {
        "run_id": run_id,
        "suite": task["suite"],
        "task": task["id"],
        "arm": arm.name,
        "model": arm.model,
        "judge": arm.judge,
        "seed": seed,
        "label": label,
        "retry": retry,
        "user": str(user),
        "started": started.isoformat(),
        "chats": chat_ids,
        "errors": errors,
        "asks": asks,
        "gold_operations": task["gold_operations"],
        "gold_memory": task.get("gold_memory"),
        "done": gold.done(task, world_log, answers),
        "answers": answers,
        "calls": calls,
        "clicks": clicks,
        "memory_log": memory,
        "world": world_log,
        "model_calls": len(log.calls),
    }


def chosen(suite: str, wanted: str = "", limit: int = 0) -> list[dict[str, Json]]:
    tasks = [*(gold.search_tasks() if suite in ("search", "all") else []), *(gold.memory_tasks() if suite in ("memory", "all") else [])]
    if wanted:
        keep = {t.strip() for t in wanted.split(",")}
        tasks = [t for t in tasks if t["id"] in keep]
    return tasks[:limit] if limit else tasks


def planned(tasks: list[dict[str, Json]], arms: list[Any], seeds: int) -> dict[str, Json]:
    """What a run would make, without making it: the runs, and the model calls the reference
    script takes for the same tasks (a real model takes about that many, often a few more)."""
    scripted = sum(len(gold.steps_of(t)) for t in tasks)
    judged = sum(1 for t in tasks for s in gold.steps_of(t) if any(k in s for k in ("rest", "web", "search", "fetch")))
    return {
        "runs": len(tasks) * len(arms) * seeds,
        "tasks": len(tasks),
        "arms": [a.name for a in arms],
        "seeds": seeds,
        "model_calls_about": scripted * len(arms) * seeds,
        "judge_calls_about": judged * seeds * sum(1 for a in arms if a.judge),
        # The gate embeds what just happened before every model call; a search or a recall embeds its query.
        "embedder_calls_about": (scripted + sum(1 for t in tasks for s in gold.steps_of(t) if "search" in s or "recall" in s)) * len(arms) * seeds,
    }


async def main(tasks: list[dict[str, Json]], arms: list[Any], seeds: int, *, approve: bool = True, label: str = "") -> list[dict[str, Json]]:
    """Every run in order, each appended to this folder's runs.jsonl as it ends."""
    from harness.run import host_for
    from vasishta.agent.providers.langchain.agent import saver

    RUNS.mkdir(parents=True, exist_ok=True)
    mocks = Lab(corpus.DECOYS)
    host = await host_for(mocks)
    done: list[dict[str, Json]] = []
    path = RUNS / "runs.jsonl"
    saved = [json.loads(line) for line in path.read_text().splitlines() if line.strip()] if path.exists() else []
    todo = pending(tasks, arms, seeds, label, saved)
    print(f"{len(todo)} runs to make; {len(tasks) * len(arms) * seeds - len(todo)} already recorded", flush=True)
    try:
        async with saver(host.config) as checkpointer:
            for arm, seed, task in todo:
                record = await one_run(host, checkpointer, mocks, arm, task, seed, approve=approve, label=label)
                with path.open("a") as out:
                    out.write(json.dumps(record, default=str) + "\n")
                done.append(record)
                word = "done" if record["done"] else "not done"
                error = f" error: {record['errors'][0][:80]}" if record["errors"] else ""
                print(f"{arm.name:44} {task['id']:20} {word:8} calls={len(record['calls'])}{error}", flush=True)
    finally:
        await host.http.aclose()
        await host.pool.close()
    return done


async def setup(*, schema_only: bool) -> dict[str, Json]:
    """The experiment's database beside the others and its schemas; then, unless schema_only, the
    services installed and the memories kept, which is the step that calls the embedder."""
    from harness import db
    from harness.config import DATABASE, TOKEN, settings
    from harness.run import host_for
    from vasishta.config import load

    base = settings(inject=True)
    made = await db.ensure_database(load().dsn.get_secret_value(), DATABASE)
    loaded = await db.ensure_schemas(base.dsn.get_secret_value())
    out: dict[str, Json] = {"database": DATABASE, "created": made, "schemas_loaded": loaded, "embedder": base.embedder.model}
    if schema_only:
        return out
    host = await host_for(Lab(corpus.DECOYS))
    try:
        async with host.pool.connection() as connection:
            await db.ensure_user(connection, TEMPLATE, "clicklog-template@example.test")
            counts = await corpus.install(host, connection, TEMPLATE, TOKEN.format(run_id="setup"))
            kept = await seeded(host, connection)
    finally:
        await host.http.aclose()
        await host.pool.close()
    return {**out, "services": len(counts), "documents": sum(counts.values()), "memories_written": kept}
