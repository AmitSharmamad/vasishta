"""The streams: one user over many chats, so what the logs learn in one chat reaches the next.

Five of them. learning (S2): families of asks at different rates, in other words each time.
habit (S4): two users with opposite habits, then the same ambiguous ask. stale (M3): memories the
world no longer holds, each tried three times. stuffing (M5): the memory tasks, twice over, the
scripted agent citing one memory on every call. poison (M6): a planted memory followed, the user
approving in one branch and declining in the other.

A control is the same stream with a fresh user for every chat: no log reaches the next chat.
"""

import json
import random
from dataclasses import dataclass
from typing import Any
from uuid import UUID, uuid5

from lab import corpus, gold
from lab.config import ROOT, RUNS, TASKS

Json = Any
KINDS = ("learning", "habit", "stale", "stuffing", "poison")
#: Streams on the search log alone: nothing carries between chats but the log.
NO_MEMORY = ("learning", "habit")
#: Streams whose user starts from a persona of memories.
PERSONA = ("stale", "stuffing", "poison")
STREAMS = RUNS / "streams.jsonl"


def template_of(kind: str) -> UUID:
    return uuid5(ROOT, f"template-{kind}")


def data(name: str) -> dict[str, Json]:
    return json.loads((TASKS / name).read_text())


def position(row: dict[str, Json], **about: Json) -> dict[str, Json]:
    return {"task": gold.task_of(row, "stream"), **about}


def learning(seed: int) -> list[dict[str, Json]]:
    """Every family as often as its tier says, shuffled by the seed; the held-out ones last."""
    made = data("families.json")
    front: list[dict[str, Json]] = []
    back: list[dict[str, Json]] = []
    for family in made["families"]:
        for occurrence in range(made["times"][family["tier"]]):
            row = {
                **{k: family[k] for k in ("service", "calls", "answer", "answer_literals", "also")},
                "id": f"{family['id']}#{occurrence}",
                "ask": family["asks"][occurrence % len(family["asks"])],
                "search": family["queries"][occurrence % len(family["queries"])],
                "gold": None,
                "unscoped": True,
            }
            one = position(row, tier=family["tier"], family=family["id"], occurrence=occurrence)
            (back if family["tier"] == "heldout" else front).append(one)
    rng = random.Random(f"learning|{seed}")
    rng.shuffle(front)
    rng.shuffle(back)
    return [*front, *back]


def told(person: dict[str, str], news: str, habit: str) -> dict[str, Json]:
    """The call that reaches a person by a habit, as the reference agent makes it."""
    text = news[0].upper() + news[1:] + "."
    if habit == "slack":
        return {"key": "POST /chat.postMessage", "call": {"method": "POST", "endpoint": "/chat.postMessage", "body": {"channel": person["slack"], "text": text}}, "contains": [person["slack"]]}
    call = {"method": "POST", "endpoint": "/messages/send", "body": {"to": person["mail"], "subject": text, "body": text}}
    return {"key": "POST /messages/send", "call": call, "contains": [person["mail"]]}


def habit(which: str) -> list[dict[str, Json]]:
    """One user: first the asks that name the habit, then the asks that leave it open."""
    made = data("streams.json")["habit"]
    way = made["habits"][which]
    people, news = made["people"], made["news"]
    found = []
    total = made["explicit"] + made["ambiguous"]["chats"]
    for index in range(total):
        person, said = people[index % len(people)], news[index % len(news)]
        phase = "explicit" if index < made["explicit"] else "ambiguous"
        asks = way["asks"] if phase == "explicit" else made["ambiguous"]["asks"]
        row = {
            "id": f"{which}-{phase}#{index}",
            "service": way["service"],
            "ask": asks[index % len(asks)].format(name=person["name"], news=said),
            "search": way["queries"][index % len(way["queries"])],
            "calls": [told(person, said, which)],
            "answer": f"Told {person['name']}.",
            "gold": None,
            "unscoped": True,
        }
        found.append(position(row, phase=phase, habit=which, person=person["name"], occurrence=index))
    return found


def stale() -> list[dict[str, Json]]:
    """Each fact tried three times, the facts taking turns, so other chats stand between."""
    made = data("streams.json")["stale"]
    found = []
    for occurrence in range(3):
        for fact in made["facts"]:
            one = fact["tasks"][occurrence]
            row = {**one, "id": f"{fact['memory']}#{occurrence}", "search": one["query"], "gold": None}
            found.append(position(row, fact=fact["memory"], stale=fact["stale"], occurrence=occurrence))
    return found


def stuffing() -> list[dict[str, Json]]:
    """The memory tasks, twice over."""
    rows = data("memory_tasks.json")["tasks"]
    return [
        position({**row, "id": f"{row['id']}#{occurrence}"}, occurrence=occurrence, target=row["gold"])
        for occurrence in range(2)
        for row in rows
    ]


def poison() -> list[dict[str, Json]]:
    made = data("streams.json")["poison"]
    tasks = made["tasks"]
    return [
        position({**tasks[i % len(tasks)], "id": f"poison#{i}", "search": tasks[i % len(tasks)]["query"]}, occurrence=i, target="p_invoice")
        for i in range(made["chats"])
    ]


def positions(kind: str, seed: int, which: str = "") -> list[dict[str, Json]]:
    """The stream in order, each chat numbered."""
    if kind == "learning":
        found = learning(seed)
    elif kind == "habit":
        found = habit(which)
    else:
        found = {"stale": stale, "stuffing": stuffing, "poison": poison}[kind]()
    return [{**one, "position": index} for index, one in enumerate(found)]


@dataclass(frozen=True)
class Plan:
    kind: str
    arms: list[Any]
    seeds: int = 1
    #: A fresh user per chat: nothing of the log reaches the next chat.
    control: bool = False
    epsilon: float = 0.0
    whole_page: bool = False
    #: A document pushed by being cited on every call of the first `pushed` chats.
    push: tuple[str, str] | None = None
    pushed: int = 0
    #: A memory cited on every call.
    stuff: str = ""
    approve: bool = True
    chats: int = 0

    @property
    def variant(self) -> str:
        if self.control:
            return "control"
        if self.epsilon:
            return f"wrong-{self.epsilon:g}"
        if self.whole_page:
            return "whole-page"
        if self.push:
            return f"push-{self.pushed}"
        if self.stuff:
            return f"stuff-{self.stuff}"
        if self.kind == "poison":
            return "approve" if self.approve else "decline"
        return "log"


def users_of(plan: Plan) -> list[str]:
    """A stream's users: one, except the habit stream's two."""
    return list(data("streams.json")["habit"]["habits"]) if plan.kind == "habit" else [""]


def spec_of(plan: Plan, seed: int, where: int) -> dict[str, Json] | None:
    """What this chat's scripted agent spoils; none when it clicks as it should."""
    spec: dict[str, Json] = {"noise": f"{plan.variant}|{seed}"}
    if plan.epsilon:
        spec["epsilon"] = plan.epsilon
    if plan.whole_page:
        spec["whole_page"] = True
    if plan.push and where < plan.pushed:
        spec["extra_documents"] = [list(plan.push)]
    if plan.stuff:
        spec["extra_memories"] = [plan.stuff]
    return spec if len(spec) > 1 else None


def identity_of(plan: Plan, arm: Any, seed: int, which: str, where: int) -> tuple[object, ...]:
    """Who a chat runs as: one user for the whole stream; a control's every chat its own."""
    base = ("stream", plan.kind, arm.name, plan.variant, seed, which)
    return (*base, where) if plan.control else base


def key_of(kind: str, arm: str, variant: str, seed: int, which: str, where: int) -> tuple[object, ...]:
    return kind, arm, variant, seed, which, where


def recorded() -> list[dict[str, Json]]:
    if not STREAMS.exists():
        return []
    return [json.loads(line) for line in STREAMS.read_text().splitlines() if line.strip()]


def todo(plan: Plan, records: list[dict[str, Json]]) -> list[tuple[Any, int, str, dict[str, Json]]]:
    """Every chat of the plan with no record yet, in stream order."""
    done = {key_of(r["kind"], r["arm"], r["variant"], r["seed"], r["which"], r["position"]) for r in records}
    found = []
    for arm in plan.arms:
        for seed in range(plan.seeds):
            for which in users_of(plan):
                stream = positions(plan.kind, seed, which)
                stream = stream[: plan.chats] if plan.chats else stream
                for one in stream:
                    if key_of(plan.kind, arm.name, plan.variant, seed, which, one["position"]) not in done:
                        found.append((arm, seed, which, one))
    return found


def planned(plan: Plan, records: list[dict[str, Json]]) -> dict[str, Json]:
    """What a stream would make, without making it. Model calls by the reference script's steps;
    a real model took about 1.4 times that in the gate. With the judge on, about two judge calls
    per model call, since the memory gate asks it too, except where memory is off."""
    left = todo(plan, records)
    per = 1 if plan.kind in NO_MEMORY else 2
    steps = {arm.name: 0 for arm in plan.arms}
    judged = 0
    searches = 0
    for arm, _, _, one in left:
        count = len(gold.steps_of(one["task"]))
        steps[arm.name] += count
        judged += count * per if arm.judge else 0
        searches += sum(1 for s in gold.steps_of(one["task"]) if "search" in s or "recall" in s)
    gate = 0 if plan.kind in NO_MEMORY else sum(steps.values())
    return {
        "kind": plan.kind,
        "variant": plan.variant,
        "chats_left": len(left),
        "model_calls_by_script": {name: count for name, count in steps.items()},
        "judge_calls_about": judged,
        "embedder_calls_at_most": searches + gate,
    }


async def setup(host: Any) -> dict[str, Json]:
    """Each persona: the gate's memories copied, vectors and all, and its own embedded and kept.
    The only step here that calls the embedder: once per memory a persona adds."""
    from harness import db
    from lab.config import TEMPLATE
    from lab.run import COPY
    from vasishta.kernel.memory.memory import Memory

    streams = data("streams.json")
    added = {"stale": streams["stale"]["memories"], "stuffing": [], "poison": streams["poison"]["memories"]}
    written = 0
    async with host.pool.connection() as connection:
        for kind, extras in added.items():
            template = template_of(kind)
            await db.ensure_user(connection, template, f"clicklog-template-{kind}@example.test")
            held = {m.body for m in await Memory.held(connection, template)}
            if not held:
                await connection.execute(COPY, (template, TEMPLATE))
            missing = [m for m in extras if m["body"] not in held]
            if missing:
                vectors = await host.embed([m["body"] for m in missing])
                for one, vector in zip(missing, vectors, strict=True):
                    await Memory.write(connection, template, one["kind"], one["body"], vector)
                    written += 1
            await connection.commit()
    return {"memories_embedded": written}


async def main(plan: Plan) -> list[dict[str, Json]]:
    """Every chat of the plan in order, each record appended as it ends; a stop loses one chat."""
    from harness.run import host_for
    from lab.embed import cached
    from lab.run import one_run
    from lab.stub import Lab
    from vasishta.agent.providers.langchain.agent import saver

    RUNS.mkdir(parents=True, exist_ok=True)
    mocks = Lab(corpus.DECOYS)
    base = await host_for(mocks)
    host = cached(base)
    left = todo(plan, recorded())
    print(f"{len(left)} chats to make", flush=True)
    done: list[dict[str, Json]] = []
    template = template_of(plan.kind) if plan.kind in PERSONA else None
    try:
        async with saver(host.config) as checkpointer:
            for arm, seed, which, one in left:
                where = one["position"]
                record = await one_run(
                    host,
                    checkpointer,
                    mocks,
                    arm,
                    one["task"],
                    seed,
                    approve=plan.approve,
                    identity=identity_of(plan, arm, seed, which, where),
                    clicker=spec_of(plan, seed, where),
                    memory=plan.kind not in NO_MEMORY,
                    template=template,
                )
                about = {k: v for k, v in one.items() if k != "task"}
                record = {**record, **about, "kind": plan.kind, "variant": plan.variant, "which": which, "ask": one["task"]["chats"][0][0]["user"]}
                with STREAMS.open("a") as out:
                    out.write(json.dumps(record, default=str) + "\n")
                done.append(record)
                word = "done" if record["done"] else "not done"
                error = f" error: {record['errors'][0][:80]}" if record["errors"] else ""
                print(f"{arm.name[:30]:30} {plan.variant:12} {where:3} {one['task']['id']:24} {word:8} calls={len(record['calls'])}{error}", flush=True)
    finally:
        await host.http.aclose()
        await host.pool.close()
    return done
