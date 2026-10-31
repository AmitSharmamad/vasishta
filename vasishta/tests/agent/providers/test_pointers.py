"""Pointers in the real loop: every message stamped, a fold hides results, read, unfold."""

import json
from uuid import UUID

import pytest
from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AIMessage, AnyMessage, BaseMessage, HumanMessage, ToolMessage
from langchain_core.messages.ai import UsageMetadata
from langchain_core.messages.tool import ToolCall
from langchain_core.runnables import RunnableConfig

from tests.conftest import Connection, Shop
from tests.world.fakes import Outcomes, Scripted, Transaction, graph_over, host_for, step
from vasishta.agent.providers.langchain.agent import Graph, Middleware
from vasishta.agent.providers.langchain.pointers import (
    Pointers,
    answered,
    folds,
    heard,
    results,
    spoken,
    stamp,
    table,
    unstamp,
    words,
)
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.host import Host
from vasishta.kernel.pointers import Fold
from vasishta.pointers import named
from vasishta.world.core.refusals import Refused
from vasishta.world.security.encryption import Encryption

CONFIG = RunnableConfig(configurable={"thread_id": "p1"})


@pytest.fixture
def host(shop: Shop, encryption: Encryption) -> Host:
    return host_for(shop.app, encryption, Outcomes())


def shown[Kind: BaseMessage](model: Scripted, kind: type[Kind]) -> list[Kind]:
    """What the model was shown at its last call, of one kind of message."""
    return [m for m in model.seen[-1] if isinstance(m, kind)]


def built(host: Host, connection: Connection, model: Scripted, kept: list[Middleware]) -> Graph:
    return graph_over(host, Transaction(connection).connections, model, kept)


async def turn(graph: Graph, model: Scripted, text: str, *replies: AIMessage) -> None:
    model.replies.extend(replies)
    await graph.ainvoke(InputAgentState(messages=[heard(text)]), CONFIG)


async def saved(graph: Graph) -> tuple[list[AnyMessage], list[Fold]]:
    """The chat as saved: its messages, and the folds read from them, none until the first fold."""
    values = (await graph.aget_state(CONFIG)).values
    return values["messages"], folds(values["messages"])


def replies(messages: list[AnyMessage]) -> dict[str, str]:
    return {
        m.tool_call_id: unstamp(str(m.content))[1] for m in messages if isinstance(m, ToolMessage)
    }


def tools(messages: list[AnyMessage]) -> list[str]:
    """The pointers of the tools' results alone, in order."""
    return [name for name, m in results(messages) if isinstance(m, ToolMessage)]


def shop(doc: str) -> dict[str, object]:
    """A call on the shop, citing the fetch result its documentation was read in."""
    return {"citations": [named("result", doc)], "service": "shop", "method": "GET"}


def docs() -> AIMessage:
    return step("f0", "fetch", reason="read the shop", service="shop", keys=["GET /x"])


@pytest.fixture
async def asked(
    host: Host, connection: Connection, service_id: UUID
) -> tuple[Graph, Scripted, str]:
    """Two turns in: the shop's docs read, then the shop called twice citing them; c1's pointer."""
    del service_id
    model = Scripted(replies=[])
    kept: list[Middleware] = [pauses(), Pointers(host.config.window_tokens)]
    graph = built(host, connection, model, kept)
    await turn(graph, model, "read", docs(), AIMessage(content="read"))
    doc = tools((await saved(graph))[0])[0]
    first = step("c1", "rest", reason="ask the shop", endpoint="/x", **shop(doc))
    second = step("c2", "rest", reason="ask again", endpoint="/y", **shop(doc))
    await turn(graph, model, "ask", first, second, AIMessage(content="one"))
    messages, _ = await saved(graph)
    return graph, model, tools(messages)[1]


async def test_every_message_is_stamped_with_a_fresh_pointer(
    asked: tuple[Graph, Scripted, str],
) -> None:
    graph, _, name = asked
    messages, folds = await saved(graph)
    named = results(messages)
    reading = [HumanMessage, AIMessage, ToolMessage, AIMessage]
    asking = [HumanMessage, AIMessage, ToolMessage, AIMessage, ToolMessage, AIMessage]
    assert [type(m) for _, m in named] == reading + asking
    assert tools(messages)[1:] == [name, named[8][0]]
    assert len({n for n, _ in named}) == 10
    assert '"status":201' in unstamp(str(named[6][1].content))[1]
    assert unstamp(str(named[4][1].content))[1] == "ask"
    assert unstamp(str(named[9][1].content))[1] == "one"
    assert folds == []


async def test_the_users_words_and_the_models_reply_are_listed_and_never_hidden(
    asked: tuple[Graph, Scripted, str],
) -> None:
    graph, model, name = asked
    messages, _ = await saved(graph)
    said, reply, other = results(messages)[4][0], results(messages)[-1][0], tools(messages)[2]
    first, last = named("user", said), named("answer", reply)
    folded = step("f1", "fold", reason="the whole turn", first=first, last=last)
    table = step("r1", "read", reason="the table")
    await turn(graph, model, "tidy", folded, table, AIMessage("two"))
    assert [m.tool_call_id for m in shown(model, ToolMessage)] == ["f0", "f1", "r1"]
    told = [unstamp(str(m.content))[1] for m in shown(model, HumanMessage)]
    assert told == ["read", "ask", "tidy"]
    assert "one" in [unstamp(str(m.content))[1] for m in shown(model, AIMessage)]
    messages, (made,) = await saved(graph)
    rows = {row["pointer"]: row for row in json.loads(replies(messages)["r1"])}
    said, reply = named("user", said), named("answer", reply)
    assert (rows[said]["tool"], rows[said]["reason"], rows[said]["block"]) == ("user", "ask", None)
    spoken = (rows[reply]["tool"], rows[reply]["reason"], rows[reply]["block"])
    assert spoken == ("answer", "one", None)
    name, other, block = named("result", name), named("result", other), named("fold", made.block)
    assert (rows[name]["block"], rows[other]["block"]) == (block, block)


async def test_a_fold_hides_the_result_and_its_call_and_a_range_hides_both(
    asked: tuple[Graph, Scripted, str],
) -> None:
    graph, model, name = asked
    folded = step("f1", "fold", reason="the shop's answer", first=named("result", name))
    await turn(graph, model, "tidy", folded, AIMessage(content="two"))
    messages, (made,) = await saved(graph)
    assert (made.first, made.last, made.reason) == (name, name, "the shop's answer")
    seen = shown(model, ToolMessage)
    assert [m.tool_call_id for m in seen] == ["f0", "c2", "f1"]
    block, body = str(seen[-1].content).split("\n", 1)
    assert block == f"[fold#{made.block}]"
    assert json.loads(body) == {"first": name, "last": name, "reason": "the shop's answer"}
    assert all(c["id"] != "c1" for m in shown(model, AIMessage) for c in m.tool_calls)
    last = named("result", tools(messages)[2])
    both = step("f2", "fold", reason="both", first=named("result", name), last=last)
    await turn(graph, model, "all of it", both, AIMessage(content="three"))
    assert [m.tool_call_id for m in shown(model, ToolMessage)] == ["f0", "f1", "f2"]


async def test_two_folds_in_one_step_both_land(asked: tuple[Graph, Scripted, str]) -> None:
    graph, model, name = asked
    other = tools((await saved(graph))[0])[2]
    first = ToolCall(id="f1", name="fold", args={"reason": "a", "first": named("result", name)})
    second = ToolCall(id="f2", name="fold", args={"reason": "b", "first": named("result", other)})
    both = AIMessage(content="", tool_calls=[first, second])
    await turn(graph, model, "tidy", both, AIMessage(content="two"))
    _, made = await saved(graph)
    assert [(one.first, one.reason) for one in made] == [(name, "a"), (other, "b")]
    assert [m.tool_call_id for m in shown(model, ToolMessage)] == ["f0", "f1", "f2"]


async def test_read_gives_a_folded_result_whole_and_the_table_names_its_block(
    asked: tuple[Graph, Scripted, str],
) -> None:
    graph, model, name = asked
    folded = step("f1", "fold", reason="the shop's answer", first=named("result", name))
    await turn(graph, model, "tidy", folded, AIMessage(content="two"))
    _, (made,) = await saved(graph)
    one = step("r1", "read", reason="again", pointer=named("result", name))
    table = step("r2", "read", reason="the table")
    await turn(graph, model, "look", one, table, AIMessage(content="three"))
    messages, _ = await saved(graph)
    answered = replies(messages)
    assert answered["r1"] == replies(messages)["c1"]
    assert answered["r1"].startswith('{"status":201')
    rows = json.loads(answered["r2"])
    first = next(row for row in rows if row["pointer"] == named("result", name))
    block = named("fold", made.block)
    assert (first["tool"], first["reason"], first["block"]) == ("rest", "ask the shop", block)
    assert first["chars"] == len(answered["c1"])
    assert all(row["block"] is None for row in rows if row["pointer"] != named("result", name))


async def test_unfold_shows_the_result_again_and_refuses_an_unknown_block(
    asked: tuple[Graph, Scripted, str],
) -> None:
    graph, model, name = asked
    folded = step("f1", "fold", reason="the shop's answer", first=named("result", name))
    await turn(graph, model, "tidy", folded, AIMessage(content="two"))
    _, (made,) = await saved(graph)
    opened = step("u1", "unfold", reason="need it", block=named("fold", made.block))
    await turn(graph, model, "back", opened, AIMessage(content="four"))
    _, folds = await saved(graph)
    assert folds == []
    assert "c1" in [m.tool_call_id for m in shown(model, ToolMessage)]
    wrong = step("u2", "unfold", reason="x", block=named("fold", "0" * 12))
    await turn(graph, model, "wrong", wrong, AIMessage(content="five"))
    messages, _ = await saved(graph)
    assert '"refusal": "malformed_call"' in replies(messages)["u2"]


def test_the_stamp_is_the_first_line_in_brackets_and_a_bare_hash_is_no_stamp() -> None:
    said = f"[answer#{'7' * 12}]\nSee result#777777777777 for the bill."
    saved = answered(AIMessage(content=said))
    assert unstamp(str(saved.content))[1] == said  # the words are kept as written, fakes and all
    assert spoken(saved).content == "See result#777777777777 for the bill."
    thought: list[str | dict[str, object]] = [{"type": "thinking"}, {"type": "text", "text": said}]
    told = spoken(answered(AIMessage(content=thought)))
    assert words(told.content) == "See result#777777777777 for the bill."
    name = "a" * 12
    assert stamp("result", name, "the body\nsecond") == f"[result#{name}]\nthe body\nsecond"
    assert unstamp(stamp("user", name, "the body\nsecond")) == (name, "the body\nsecond")
    for bare in ('{"status": 201}', "notapointer1\nrest", f"{name}\nrest", f"[thing#{name}]\nrest"):
        assert unstamp(bare) == (None, bare)
    assert table([], []) == "[]"


async def test_the_fill_line_is_the_last_thing_the_model_reads_and_is_never_saved(
    host: Host, connection: Connection
) -> None:
    model = Scripted(replies=[])
    kept: list[Middleware] = [pauses(), Pointers(128_000)]
    graph = built(host, connection, model, kept)
    counted = UsageMetadata(input_tokens=900, output_tokens=100, total_tokens=1000)
    await turn(graph, model, "ask", AIMessage(content="one", usage_metadata=counted))
    assert unstamp(str(model.seen[0][-1].content))[1] == "ask"
    await turn(graph, model, "again", AIMessage(content="two"))
    assert model.seen[1][-1].content == "ctx window: 1k/128k"
    messages, _ = await saved(graph)
    assert all("ctx window" not in str(m.content) for m in messages)


async def test_shown_over_the_window_the_model_must_fold_or_the_turn_ends(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    del service_id
    model = Scripted(replies=[])
    kept: list[Middleware] = [pauses(), Pointers(1000)]
    graph = built(host, connection, model, kept)
    over = UsageMetadata(input_tokens=1200, output_tokens=100, total_tokens=1300)
    await turn(graph, model, "read", docs(), AIMessage(content="read"))
    doc = tools((await saved(graph))[0])[0]
    ask = step("c1", "rest", reason="ask the shop", endpoint="/x", **shop(doc))
    counted = ask.model_copy(update={"usage_metadata": over})
    await turn(graph, model, "ask", counted, AIMessage(content="one"))
    more = step("c2", "rest", reason="again", endpoint="/y", **shop(doc))
    with pytest.raises(Refused, match="did not fold"):
        await turn(graph, model, "more", more)
    messages, _ = await saved(graph)
    name = tools(messages)[1]
    model.replies.clear()
    await turn(
        graph,
        model,
        "tidy",
        step("f1", "fold", reason="done with the shop", first=named("result", name)),
        AIMessage(content="two"),
    )
    assert model.seen[-1][-1].content == "ctx window: 1k/1k"


async def test_the_table_names_the_block_in_view_when_folds_nest(
    asked: tuple[Graph, Scripted, str],
) -> None:
    graph, model, name = asked
    folded = step("f1", "fold", reason="the shop", first=named("result", name))
    await turn(graph, model, "tidy", folded, AIMessage(content="two"))
    _, (inner,) = await saved(graph)
    await turn(
        graph,
        model,
        "tidier",
        step("f2", "fold", reason="the tidying too", first=named("fold", inner.block)),
        step("r1", "read", reason="the table"),
        AIMessage(content="three"),
    )
    messages, (_, outer) = await saved(graph)
    rows = {row["pointer"]: row["block"] for row in json.loads(replies(messages)["r1"])}
    assert rows[named("result", name)] == named("fold", outer.block)
    assert rows[named("fold", inner.block)] == named("fold", outer.block)
    opened = step("u1", "unfold", reason="x", block=named("fold", inner.block))
    await turn(graph, model, "back", opened, AIMessage(content="four"))
    messages, _ = await saved(graph)
    assert f"inside block fold#{outer.block}" in replies(messages)["u1"]
