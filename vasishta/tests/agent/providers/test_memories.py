"""Memories in the real loop: shown after what just happened, logged as shown and as used."""

import math

import pytest
from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage
from langchain_core.messages.tool import ToolCall
from langchain_core.runnables import RunnableConfig

from tests.conftest import Connection
from tests.world.fakes import (
    Embedder,
    Outcomes,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    vector,
)
from vasishta.agent.http.users import USER
from vasishta.agent.providers.langchain.lookup import Lookup
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.kernel.memory.log import HEADER, Log
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import shown
from vasishta.world.security.encryption import Encryption

CONFIG = RunnableConfig(configurable={"thread_id": "m1"})


def nearness(text: str, kept: list[float]) -> str:
    """The cosine between the fake embedder's vector for the text and a kept one, as shown."""
    mine = vector(text)
    dot = sum(a * b for a, b in zip(mine, kept, strict=True))
    return f"{dot / (math.hypot(*mine) * math.hypot(*kept)):.2f}"


@pytest.fixture
def embedder() -> Embedder:
    return Embedder()


def shown_lines(seen: list[BaseMessage]) -> list[str]:
    """Every memory line the model read at one call, across its blocks."""
    blocks = [str(m.content) for m in seen if str(m.content).startswith(HEADER)]
    return [line for block in blocks for line in block.splitlines() if line.startswith("- ")]


def recalling(memory_id: str) -> Scripted:
    """A model that searches once, citing the memory, then answers."""
    recall = ToolCall(
        id="c1",
        name="search",
        args={"reason": "check the shop's days", "citations": [memory_id], "query": "shipping"},
    )
    return Scripted(
        replies=[AIMessage(content="", tool_calls=[recall]), AIMessage(content="Mondays")]
    )


async def test_memories_are_shown_after_each_observation_and_logged(
    connection: Connection, encryption: Encryption, embedder: Embedder
) -> None:
    host = host_for(embedder.app, encryption, Outcomes())
    kept = await Memory.write(connection, USER, "fact", "the shop ships on Mondays", [1.0] * 8)
    connections = Transaction(connection).connections
    model = recalling(shown("memory", kept.id))
    lookup = [pauses(), Lookup(host, connections, USER), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, model, lookup)
    await graph.ainvoke(
        InputAgentState(messages=[HumanMessage("when does the shop ship?")]), CONFIG
    )

    first, second = model.seen
    asked = nearness("when does the shop ship?", [1.0] * 8)
    today = kept.updated_at.date().isoformat()
    unseen = (
        f"- {shown('memory', kept.id)} (fact, {asked}, shown 0, named 0, last used never, "
        f"revised {today}): the shop ships on Mondays"
    )
    assert isinstance(first[1], HumanMessage)  # after the instructions
    assert first[2].content == f"{HEADER}\n{unseen}"
    # the second call: the memory is in view from the first, re-placed after the turn's message
    assert isinstance(second[-1], ToolMessage)
    kept_line = str(second[2].content)
    assert kept_line.startswith(
        f"{HEADER}\n- {shown('memory', kept.id)} (fact, in view, shown 1, named 1"
    )
    assert embedder.seen[0] == ["when does the shop ship?"]
    assert embedder.seen[-1][0].startswith("check the shop's days\n")
    state = await graph.aget_state(CONFIG)
    assert not any(str(m.content).startswith(HEADER) for m in state.values["messages"])
    rows = await Log.of(connection, kept.id)
    assert [(r.chat_id, r.shown, r.used) for r in rows] == [("m1", True, True)]


async def test_without_injection_nothing_is_shown_and_what_the_model_names_is_still_logged(
    connection: Connection, encryption: Encryption, embedder: Embedder
) -> None:
    host = host_for(embedder.app, encryption, Outcomes(), inject=False)
    kept = await Memory.write(connection, USER, "fact", "the shop ships on Mondays", [1.0] * 8)
    connections = Transaction(connection).connections
    model = recalling(shown("memory", kept.id))
    lookup = [pauses(), Lookup(host, connections, USER), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, model, lookup)
    await graph.ainvoke(
        InputAgentState(messages=[HumanMessage("when does the shop ship?")]), CONFIG
    )
    assert embedder.seen == [["shipping"]]  # the recall's own query; no lookup at all
    assert not any(str(m.content).startswith(HEADER) for call in model.seen for m in call)
    rows = await Log.of(connection, kept.id)
    assert [(r.shown, r.used, r.answer) for r in rows] == [(False, True, "unjudged")]


async def test_the_pinned_rule_is_shown_at_the_turns_first_call_and_passes_no_judge(
    connection: Connection, encryption: Encryption, embedder: Embedder
) -> None:
    host = host_for(embedder.app, encryption, Outcomes())
    rule = await Memory.write(
        connection, USER, "procedure", "name a memory only when it steered", vector("rule")
    )
    rule = await rule.revise(connection, None, None, None, pinned=True)
    far = await Memory.write(
        connection, USER, "fact", "the shop ships on Mondays", vector("mondays")
    )
    connections = Transaction(connection).connections
    model = recalling(shown("memory", far.id))
    lookup = [pauses(), Lookup(host, connections, USER), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, model, lookup)
    await graph.ainvoke(
        InputAgentState(messages=[HumanMessage("when does the shop ship?")]), CONFIG
    )

    first, second = model.seen
    lines = shown_lines(first)
    assert any(
        line.startswith(f"- {shown('memory', rule.id)} (procedure, in view, shown 0")
        for line in lines
    )
    assert any(line.startswith(f"- {shown('memory', far.id)} (fact, 0.") for line in lines)
    # the second call: the rule stays in view, logged once, and is no candidate again
    kept_lines = shown_lines(second)
    assert sum(line.startswith(f"- {shown('memory', rule.id)}") for line in kept_lines) == 1
    assert any(
        line.startswith(f"- {shown('memory', rule.id)} (procedure, in view, shown 1")
        for line in kept_lines
    )
    rows = await Log.of(connection, rule.id)
    assert [(r.shown, r.used, r.answer) for r in rows] == [(True, False, "unjudged")]
