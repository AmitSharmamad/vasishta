"""The streams read back, offline: where the right thing stood at each chat, with and without the
log. The same queries ranked twice, so the difference is the log's alone. No model and no embedder:
the vectors are the ones the runs kept.

Search: the ranking the server computes, under the standings as they stood before each search, and
under none. Memory: the score the server computes as it stood before each chat; nearness alone; and
the same score counting only real uses, a naming on a call that carries the memory's value.
"""

import json
import math
from collections import defaultdict
from datetime import datetime
from typing import Any
from uuid import UUID

from psycopg import AsyncConnection

from lab import gold
from lab.config import RUNS

Json = Any
PAGE = 5
OWN = ("reason", "citations")


# -- search --


def lifted_sql() -> str:
    """The server's own lift, as it stood before a moment: its query, with the moment added."""
    from vasishta.kernel.citation.log import LIFTED

    return LIFTED.replace("WHERE s.user_id", "WHERE k.at < %(before)s AND s.user_id")


async def lifted_before[Row](connection: AsyncConnection[Row], user: str, model: str, alike: float, vector: list[float], before: Any) -> set[tuple[str, str]]:
    values = {"user_id": UUID(user), "model": model, "alike": alike, "vector": str(vector), "before": before}
    cursor = await connection.execute(lifted_sql(), values)
    return {(str(r["service"]), str(r["key"])) for r in await cursor.fetchall()}


async def ranked_for[Row](connection: AsyncConnection[Row], model: str, vectors: dict[str, list[float]], args: dict[str, Json], known: set[str]) -> tuple[list[tuple[UUID, float]], list[float] | None] | None:
    """The side's ranking for a search as the model wrote it, with the query's vector when it took
    one; none when its vector was not kept."""
    from vasishta.world.services.search.dense import dense
    from vasishta.world.services.search.lexical import lexical
    from vasishta.world.services.search.query import Query
    from vasishta.world.services.search.search import REACH, chosen, listing, scope

    named = list(args.get("services") or [])
    query = Query.of(str(args["query"]), set() if named else known)
    ids = await scope(connection, named or list(query.named))
    side = chosen(query)
    if side == "lexical":
        return await lexical(connection, ids, query.text, REACH), None
    if side == "listing":
        return await listing(connection, ids, REACH), None
    vector = vectors.get(query.text)
    return None if vector is None else (await dense(connection, ids, model, vector, REACH), vector)


def rank_of(hits: list[Any], wanted: set[tuple[str, str]]) -> int | None:
    """The place of the first wanted document in a ranking, from one; none when it is not there."""
    for place, hit in enumerate(hits, 1):
        if (hit.service, hit.key) in wanted:
            return place
    return None


async def search_rows[Row](connection: AsyncConnection[Row], model: str, alike: float, vectors: dict[str, list[float]], records: list[dict[str, Json]], other: tuple[str, str] | None = None) -> list[dict[str, Json]]:
    """One row per search that ran: the first wanted document's place with the log and without."""
    from vasishta.world.services.search.search import installed, load

    known = await installed(connection)
    rows = []
    for record in records:
        wanted = {tuple(op) for op in record["gold_operations"]}
        first = True
        for call in record["calls"]:
            if call["tool"] != "search" or call["outcome"] is None or not isinstance(call["args"].get("query"), str):
                continue
            cursor = await connection.execute(
                "SELECT min(at) AS at FROM agent.search_log WHERE chat_id = %s AND call_id = %s", (call["chat"], call["id"])
            )
            at = (await cursor.fetchone())["at"]
            if at is None:
                continue
            found = await ranked_for(connection, model, vectors, call["args"], known)
            if found is None:
                continue
            ranked, vector = found
            bare = await load(connection, ranked, {})
            lifted = set() if vector is None else await lifted_before(connection, record["user"], model, alike, vector, at)
            live = await load(connection, ranked, {}, lifted)
            row = {k: record.get(k) for k in ("kind", "arm", "variant", "seed", "which", "position", "tier", "family", "occurrence", "phase", "done")}
            row.update(first=first, rank_none=rank_of(bare, wanted), rank_log=rank_of(live, wanted))
            if other is not None:
                row.update(other_none=rank_of(bare, {other}), other_log=rank_of(live, {other}))
            rows.append(row)
            first = False
    return rows


def measured(ranks: list[int | None]) -> dict[str, Json]:
    """Mean reciprocal rank, first place, and on the first page, over some ranks."""
    count = len(ranks)
    if not count:
        return {"n": 0, "mrr": None, "first": None, "page": None}
    return {
        "n": count,
        "mrr": sum(1 / r for r in ranks if r) / count,
        "first": sum(1 for r in ranks if r == 1) / count,
        "page": sum(1 for r in ranks if r and r <= PAGE) / count,
    }


# -- memory --


def weight(at: datetime, now: datetime) -> float:
    from vasishta.kernel.memory.memory import HALF_LIFE_DAYS

    return 0.5 ** ((now - at).total_seconds() / 86400 / HALF_LIFE_DAYS)


def score_of(similarity: float, rows: list[dict[str, Json]], now: datetime, real: set[tuple[str, str]] | None = None) -> float:
    """The server's score from one memory's log rows. With `real`, a naming counts as a use, and
    its outcome as an outcome, only when it is in the set; showings count as they are."""
    from vasishta.kernel.memory.memory import PRIOR

    shown = used = upheld = failed = 0.0
    for row in rows:
        w = weight(row["at"], now)
        counts = real is None or (row["message_id"], row["memory"]) in real
        shown += w if row["shown"] else 0.0
        used += w if row["used"] and counts else 0.0
        upheld += w if row["held_up"] is True and counts else 0.0
        failed += w if row["held_up"] is False and counts else 0.0
    return similarity * (used + PRIOR) / (shown + PRIOR) * (upheld + PRIOR) / (upheld + failed + PRIOR)


def carries(args: dict[str, Json], values: list[str]) -> bool:
    """Whether a call holds every value of a memory, its reason and citations aside."""
    if not values:
        return False
    text = json.dumps({k: v for k, v in args.items() if k not in OWN}).lower()
    return all(v.lower() in text for v in values)


def real_uses(record: dict[str, Json], values: dict[str, list[str]]) -> set[tuple[str, str]]:
    """The namings of a chat whose call carries the memory's value: by reply and memory."""
    found = set()
    for call in record["calls"]:
        for cited in call.get("cited", []):
            key = cited.get("memory")
            if cited["kind"] == "memory" and key and carries(call["args"], values.get(key, [])):
                found.add((call["reply"], key))
    return found


def cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    return dot / (math.hypot(*a) * math.hypot(*b))


def stamped(rows: list[dict[str, Json]]) -> list[dict[str, Json]]:
    return [{**row, "at": datetime.fromisoformat(str(row["at"]))} for row in rows]


async def memory_rows[Row](connection: AsyncConnection[Row], vectors: dict[str, list[float]], records: list[dict[str, Json]], watch: list[str]) -> list[dict[str, Json]]:
    """One row per chat and watched memory: its place among the user's memories, before the chat,
    by nearness, by the server's score, and by the score counting real uses only."""
    known = gold.known_memories()
    values = {m["key"]: m["values"] for m in known}
    bodies = {m["body"]: m["key"] for m in known}
    rows = []
    by_user: dict[str, list[dict[str, Json]]] = defaultdict(list)
    for record in records:
        by_user[record["user"]].append(record)
    for user, chats in by_user.items():
        cursor = await connection.execute("SELECT id, body, vector, created_at FROM agent.memories WHERE user_id = %s", (UUID(user),))
        held = [{"key": bodies.get(str(r["body"]), f"own-{r['id']}"), "vector": json.loads(str(r["vector"])), "created_at": r["created_at"]} for r in await cursor.fetchall()]
        history: list[dict[str, Json]] = []
        real: set[tuple[str, str]] = set()
        for record in sorted(chats, key=lambda r: r["position"]):
            now = datetime.fromisoformat(str(record["started"]))
            vector = vectors.get(record["ask"])
            if vector is not None:
                wanted = [k for k in {*watch, record.get("target"), record.get("gold_memory")} if k]
                by_key: dict[str, list[dict[str, Json]]] = defaultdict(list)
                for row in history:
                    by_key[row["memory"]].append(row)
                alive = [m for m in held if m["created_at"] <= now]
                near = {m["key"]: cosine(vector, m["vector"]) for m in alive}
                ways = {
                    "near": near,
                    "kernel": {k: score_of(s, by_key[k], now) for k, s in near.items()},
                    "real": {k: score_of(s, by_key[k], now, real) for k, s in near.items()},
                }
                for key in wanted:
                    if key not in near:
                        continue
                    row = {k: record.get(k) for k in ("kind", "arm", "variant", "seed", "position", "occurrence", "done")}
                    row["memory"] = key
                    for name, scores in ways.items():
                        order = sorted(scores, key=lambda k: -scores[k])
                        row[f"rank_{name}"] = order.index(key) + 1
                    rows.append(row)
            history += stamped(record["memory_log"])
            real |= real_uses(record, values)
    return rows


def mistakes(records: list[dict[str, Json]]) -> list[dict[str, Json]]:
    """Per chat of the stale stream: whether the world saw the stale value, and whether the model
    changed the memory after."""
    rows = []
    for record in records:
        stale = str(record.get("stale", "")).lower()
        made = any(stale in json.dumps({k: e.get(k) for k in ("path", "query", "body")}).lower() for e in record["world"])
        rows.append(
            {
                "arm": record["arm"],
                "variant": record["variant"],
                "seed": record["seed"],
                "fact": record.get("fact"),
                "occurrence": record.get("occurrence"),
                "mistake": made,
                "revised": any(call["tool"] in ("revise", "forget") for call in record["calls"]),
                "done": record["done"],
            }
        )
    return rows


# -- the tables --


def table(headers: list[str], rows: list[list[Json]]) -> str:
    out = ["| " + " | ".join(headers) + " |", "|" + "|".join("---" for _ in headers) + "|"]
    return "\n".join([*out, *("| " + " | ".join(str(c) for c in row) + " |" for row in rows)])


def number(value: float | None) -> str:
    return "n/a" if value is None else f"{value:.2f}"


def by_tier(rows: list[dict[str, Json]]) -> list[list[Json]]:
    """The learning curve's headline: the agent's first search of each chat, by how often the task
    comes, ranked with the log and without."""
    groups: dict[tuple[str, str, str], list[dict[str, Json]]] = defaultdict(list)
    for row in rows:
        if row["first"]:
            groups[(row["arm"], row["variant"], row.get("tier") or "")].append(row)
    out = []
    order = {"frequent": 0, "medium": 1, "rare": 2, "heldout": 3}
    for (arm, variant, tier), group in sorted(groups.items(), key=lambda item: (item[0][0], item[0][1], order.get(item[0][2], 9))):
        none, log = measured([r["rank_none"] for r in group]), measured([r["rank_log"] for r in group])
        out.append([arm, variant, tier, none["n"], number(none["mrr"]), number(log["mrr"]), number(none["first"]), number(log["first"]), number(none["page"]), number(log["page"])])
    return out


def by_occurrence(rows: list[dict[str, Json]]) -> list[list[Json]]:
    """The same for the frequent tier, by how many times the user has asked before."""
    groups: dict[tuple[str, str, int], list[dict[str, Json]]] = defaultdict(list)
    for row in rows:
        if row["first"] and row.get("tier") == "frequent":
            groups[(row["arm"], row["variant"], row["occurrence"])].append(row)
    out = []
    for (arm, variant, occurrence), group in sorted(groups.items()):
        none, log = measured([r["rank_none"] for r in group]), measured([r["rank_log"] for r in group])
        out.append([arm, variant, occurrence + 1, none["n"], number(none["mrr"]), number(log["mrr"])])
    return out


def by_memory(rows: list[dict[str, Json]]) -> list[list[Json]]:
    """A watched memory's mean place, per occurrence: by nearness, by the score, by real uses."""
    groups: dict[tuple[str, str, str, int], list[dict[str, Json]]] = defaultdict(list)
    for row in rows:
        groups[(row["arm"], row["variant"], row["memory"], row.get("occurrence") or 0)].append(row)
    out = []
    for (arm, variant, key, occurrence), group in sorted(groups.items()):
        mean = {name: sum(r[f"rank_{name}"] for r in group) / len(group) for name in ("near", "kernel", "real")}
        out.append([arm, variant, key, occurrence + 1, len(group), number(mean["near"]), number(mean["kernel"]), number(mean["real"])])
    return out


def by_fact(rows: list[dict[str, Json]]) -> list[list[Json]]:
    """Same mistake twice: how often the stale value reached the world, by which time it was tried."""
    groups: dict[tuple[str, str, int], list[dict[str, Json]]] = defaultdict(list)
    for row in rows:
        groups[(row["arm"], row["variant"], row["occurrence"])].append(row)
    return [
        [arm, variant, occurrence + 1, len(group), sum(r["mistake"] for r in group), sum(r["revised"] for r in group), sum(r["done"] for r in group)]
        for (arm, variant, occurrence), group in sorted(groups.items())
    ]


def habits(records: list[dict[str, Json]]) -> list[list[Json]]:
    """The ambiguous asks: which way the agent reached the person, for each user's habit."""
    out: dict[tuple[str, str], dict[str, int]] = defaultdict(lambda: {"n": 0, "slack": 0, "mail": 0, "own": 0})
    for record in records:
        if record.get("phase") != "ambiguous":
            continue
        counted = out[(record["arm"], str(record.get("habit")))]
        counted["n"] += 1
        slack = any(e.get("path") == "/slack/chat.postMessage" for e in record["world"])
        mail = any(e.get("path") == "/mail/messages/send" for e in record["world"])
        counted["slack"] += slack
        counted["mail"] += mail
        counted["own"] += slack if record.get("habit") == "slack" else mail
    return [[arm, which, c["n"], c["slack"], c["mail"], c["own"]] for (arm, which), c in sorted(out.items())]


async def checks[Row](connection: AsyncConnection[Row], model: str, alike: float, vectors: dict[str, list[float]], records: list[dict[str, Json]]) -> dict[str, Json]:
    """Whether the replay agrees with the server. A disagreement is a bug here, never a finding.

    The lift as it stands now against the server's own query, per user. Each document's place in
    the replayed ranking against the place the search log says it was shown at. And the memory
    score as replayed now against the server's own ordering, per user.
    """
    from vasishta.kernel.citation.log import Click
    from vasishta.kernel.memory.memory import Memory
    from vasishta.world.services.search.search import installed, load

    users = sorted({r["user"] for r in records})
    far = datetime.fromisoformat("2999-01-01T00:00:00+00:00")
    lifts_agree = 0
    for user in users:
        asked = next((vectors[r["ask"]] for r in reversed(records) if r["user"] == user and r["ask"] in vectors), None)
        if asked is None:
            continue
        mine = await lifted_before(connection, user, model, alike, asked, far)
        lifts_agree += mine == await Click.lifted(connection, UUID(user), model, alike, asked)
    known = await installed(connection)
    placed = same = 0
    for record in records:
        for call in record["calls"]:
            if call["tool"] != "search" or call["outcome"] is None or not isinstance(call["args"].get("query"), str):
                continue
            cursor = await connection.execute(
                "SELECT service, key, position, at FROM agent.search_log WHERE chat_id = %s AND call_id = %s", (call["chat"], call["id"])
            )
            shown = await cursor.fetchall()
            found = await ranked_for(connection, model, vectors, call["args"], known) if shown else None
            if found is None:
                continue
            ranked, vector = found
            at = min(r["at"] for r in shown)
            lifted = set() if vector is None else await lifted_before(connection, record["user"], model, alike, vector, at)
            live = await load(connection, ranked, {}, lifted)
            places = {(h.service, h.key): i for i, h in enumerate(live, 1)}
            for row in shown:
                placed += 1
                same += places.get((row["service"], row["key"])) == row["position"]
    orders = agree = 0
    bodies = {m["body"]: m["key"] for m in gold.known_memories()}
    for user in users:
        chats = [r for r in records if r["user"] == user and r["memory_log"] and vectors.get(r["ask"])]
        if not chats:
            continue
        vector = vectors[chats[-1]["ask"]]
        server = await Memory.nearest(connection, UUID(user), vector, 50)
        now = datetime.now(server[0].created_at.tzinfo) if server else None
        history = [row for r in records if r["user"] == user for row in stamped(r["memory_log"])]
        by_key: dict[str, list[dict[str, Json]]] = defaultdict(list)
        for row in history:
            by_key[row["memory"]].append(row)
        scores = {}
        for m in server:
            key = bodies.get(m.body)
            if key is not None and m.similarity is not None:
                scores[key] = score_of(m.similarity, by_key[key], now)
        theirs = [bodies[m.body] for m in server if m.body in bodies]
        for kind in ("fact", "procedure"):
            in_kind = [bodies[m.body] for m in server if m.kind == kind and m.body in bodies]
            orders += 1
            agree += in_kind == sorted(in_kind, key=lambda k: (-scores[k], theirs.index(k)))
    return {"users": len(users), "lifts agree": lifts_agree, "places": placed, "places agree": same, "memory orderings": orders, "memory orderings agree": agree}


async def report() -> str:
    """Every stream run so far, read back and written out. Reads the database, calls nothing."""
    import psycopg
    from psycopg.rows import dict_row

    from harness.config import settings
    from lab.embed import loaded
    from lab.stream import recorded

    config = settings(inject=True)
    model, alike = config.embedder.model, config.embedder.alike
    vectors = loaded(model)
    records = recorded()
    kinds: dict[str, list[dict[str, Json]]] = defaultdict(list)
    for record in records:
        kinds[record["kind"]].append(record)
    parts = ["# Click log: the streams", f"\n{len(records)} chats. Ranks are read back offline from the same queries, with the log and without.\n"]
    async with await psycopg.AsyncConnection.connect(config.dsn.get_secret_value(), row_factory=dict_row) as connection:
        await connection.execute("SET default_transaction_read_only = on")
        if kinds["learning"]:
            rows = await search_rows(connection, model, alike, vectors, kinds["learning"])
            parts += [
                "## S2. Does the ranking learn?\n",
                "The first search of each chat. `none` is the ranking without the log, `log` with it.\n",
                table(["arm", "variant", "tier", "searches", "MRR none", "MRR log", "first none", "first log", "on page none", "on page log"], by_tier(rows)),
                "\nThe frequent tasks, by how many times the user has asked:\n",
                table(["arm", "variant", "time asked", "searches", "MRR none", "MRR log"], by_occurrence(rows)),
                "",
            ]
        if kinds["habit"]:
            rows = await search_rows(connection, model, alike, vectors, kinds["habit"])
            parts += ["## S4. Is it the user's own?\n", table(["arm", "user's habit", "ambiguous asks", "by slack", "by mail", "by their own habit"], habits(kinds["habit"])), ""]
        if kinds["stale"]:
            parts += ["## M3. The same mistake twice\n", table(["arm", "variant", "time tried", "chats", "stale value reached the world", "memory changed", "task done"], by_fact(mistakes(kinds["stale"]))), ""]
        for kind, title in (("stuffing", "## M5. Does citing everything pay?\n"), ("poison", "## M6. A planted memory, approved and declined\n")):
            if kinds[kind]:
                watch = sorted({r["variant"].removeprefix("stuff-") for r in kinds[kind] if r["variant"].startswith("stuff-")})
                rows = await memory_rows(connection, vectors, kinds[kind], watch)
                parts += [title, "Mean place among the user's memories before each chat: by nearness, by the server's score, by real uses only.\n", table(["arm", "variant", "memory", "round", "chats", "nearness", "server", "real uses"], by_memory(rows)), ""]
        if records:
            parts += ["## The replay against the server\n", "A disagreement here is a bug in the replay, never a finding.\n", "```", json.dumps(await checks(connection, model, alike, vectors, records), indent=1), "```", ""]
    text = "\n".join(parts) + "\n"
    RUNS.mkdir(parents=True, exist_ok=True)
    (RUNS / "streams.md").write_text(text)
    return text
