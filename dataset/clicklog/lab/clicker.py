"""The scripted agent with its clicks spoiled on purpose: the mechanism's curve, at no model's cost.

It always makes the right call; only what it cites changes. Wrong with some probability, citing
the whole page, or citing one chosen thing on every call: a pushed document, a stuffed memory.
"""

import json
import random
from typing import Any

from langchain_core.messages import AIMessage, BaseMessage, ToolMessage
from langchain_core.outputs import ChatResult
from psycopg import AsyncConnection
from pydantic import Field

from lab import gold
from lab.record import Scripted
from vasishta.agent.providers.langchain.pointers import unstamp, words
from vasishta.pointers import shown

Json = Any
CALLS = ("rest", "web")


def page_of(messages: list[BaseMessage]) -> list[dict[str, Json]]:
    """The hits of the last search the model made: what it could have clicked."""
    for message in reversed(messages):
        if isinstance(message, ToolMessage) and message.name == "search":
            try:
                body = json.loads(unstamp(words(message.content))[1])
            except ValueError:
                return []
            hits = body.get("hits") if isinstance(body, dict) else None
            return [h for h in hits if isinstance(h, dict)] if isinstance(hits, list) else []
    return []


def spoiled(cited: list[str], page: list[dict[str, Json]], service: str, rng: random.Random, epsilon: float) -> list[str]:
    """A call's citations with its document swapped, with probability epsilon, for another of the
    same service on the page; with none there, another of any service stands beside it, since the
    kernel refuses a call that cites no document of its own service."""
    if rng.random() >= epsilon:
        return cited
    held = [p for p in cited if p.startswith("document#")]
    others = [h["id"] for h in page if h.get("id") not in cited]
    same = [h["id"] for h in page if h.get("id") not in cited and h.get("service") == service]
    if same and held:
        return [rng.choice(same) if p == held[0] else p for p in cited]
    return [*cited, rng.choice(others)] if others else cited


class Clicker(Scripted):
    epsilon: float = 0.0
    whole_page: bool = False
    extra: list[str] = Field(default_factory=list)
    noise: str = ""

    def _generate(self, messages: list[BaseMessage], stop: Any = None, run_manager: Any = None, **kwargs: Any) -> ChatResult:
        result = super()._generate(messages, stop=stop, run_manager=run_manager, **kwargs)
        reply = result.generations[0].message
        if not isinstance(reply, AIMessage) or not reply.tool_calls:
            return result
        call = reply.tool_calls[0]
        args = call["args"]
        cited = args.get("citations")
        if not isinstance(cited, list):
            return result
        page = page_of(messages)
        rng = random.Random(f"{self.noise}|{self.task.get('id')}|{len(messages)}")
        if call["name"] in CALLS and self.epsilon:
            named = gold.target(call["name"], args)
            cited = spoiled(cited, page, named[0] if named else "", rng, self.epsilon)
        if call["name"] in CALLS and self.whole_page:
            cited = [*cited, *(h["id"] for h in page if h.get("id") not in cited)]
        args["citations"] = [*cited, *(p for p in self.extra if p not in cited)]
        return result


async def knobs[Row](connection: AsyncConnection[Row], user: Any, spec: dict[str, Json]) -> dict[str, Json]:
    """A clicker's settings, with the things it must cite turned into this user's pointers."""
    from vasishta.kernel.memory.memory import Memory

    extra: list[str] = []
    for service, key in spec.get("extra_documents", []):
        cursor = await connection.execute(
            "SELECT d.id FROM world.documents d JOIN world.services s ON s.id = d.service_id WHERE s.name = %s AND d.key = %s",
            (service, key),
        )
        row = await cursor.fetchone()
        if row is None:
            message = f"no document {service} {key}"
            raise ValueError(message)
        extra.append(shown("document", row["id"]))
    bodies = {m["key"]: m["body"] for m in gold.known_memories()}
    held = {m.body: m for m in await Memory.held(connection, user)}
    for key in spec.get("extra_memories", []):
        extra.append(shown("memory", held[bodies[key]].id))
    return {"epsilon": float(spec.get("epsilon", 0.0)), "whole_page": bool(spec.get("whole_page")), "extra": extra, "noise": str(spec.get("noise", ""))}
