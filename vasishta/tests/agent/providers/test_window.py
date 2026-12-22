"""New: a fresh chat from a brief and pointers; read reaches back along the chats it came from."""

import json
from typing import TypedDict
from uuid import UUID

from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from tests.conftest import Connection, Shop
from tests.world.fakes import (
    OTHER,
    USER,
    Outcomes,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    step,
)
from vasishta.agent.providers.langchain.agent import Graph
from vasishta.agent.providers.langchain.owner import config_for
from vasishta.agent.providers.langchain.pointers import (
    Pointers,
    answered,
    results,
    unstamp,
    words,
)
from vasishta.agent.providers.langchain.process import opened, opening
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.pointers import bare, named
from vasishta.world.security.encryption import Encryption


class Begun(TypedDict):
    """What a `new` reply opens, as the test reads it back."""

    chat: str
    brief: str
    pointers: list[dict[str, str]]


def replies(messages: list[object]) -> dict[str, str]:
    return {
        m.tool_call_id: unstamp(words(m.content))[1] for m in messages if isinstance(m, ToolMessage)
    }


def test_the_opening_reads_back_as_it_was_written() -> None:
    rows = [{"pointer": "a" * 12, "tool": "rest", "reason": "ask the shop"}]
    text = opening("c" * 12, {"brief": "the shop is asked; next, the bill", "pointers": rows})
    assert opened(text) == (
        "c" * 12,
        "the shop is asked; next, the bill",
        [("a" * 12, "rest", "ask the shop")],
    )
    assert opened(opening("c" * 12, {"brief": "nothing carried", "pointers": []})) == (
        "c" * 12,
        "nothing carried",
        [],
    )
    assert opened("hello") is None


async def handed_off(
    shop: Shop, encryption: Encryption, connection: Connection
) -> tuple[Graph, Scripted, str, Begun]:
    """A chat that asked the shop and started a new one carrying that: what `new` opened."""
    host = host_for(shop.app, encryption, Outcomes())
    model = Scripted(replies=[])
    kept = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, Transaction(connection).connections, model, kept)
    first = config_for("1" * 12, USER)
    read = step("f0", "fetch", reason="read the shop", service="shop", keys=["GET /x"])
    model.replies.extend([read, AIMessage(content="read")])
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("read")]), first)
    kept = (await graph.aget_state(first)).values["messages"]
    doc = next(n for n, m in results(kept) if isinstance(m, ToolMessage))
    cited = {
        "citations": [named("result", doc)],
        "service": "shop",
        "method": "GET",
        "endpoint": "/x",
    }
    model.replies.extend([step("c1", "rest", reason="ask the shop", **cited), AIMessage("asked")])
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("ask")]), first)
    kept = (await graph.aget_state(first)).values["messages"]
    name = next(n for n, m in results(kept) if isinstance(m, ToolMessage) and m.name == "rest")
    carried = [named("result", name)]
    begin = step(
        "n1", "new", reason="done here", brief="the shop answered; next, the bill", pointers=carried
    )
    model.replies.extend([begin, AIMessage(content="continued")])
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("move on")]), first)
    begun: Begun = json.loads(replies((await graph.aget_state(first)).values["messages"])["n1"])
    return graph, model, name, begun


async def test_new_carries_a_pointer_the_next_chat_reads_as_its_own(
    shop: Shop, encryption: Encryption, connection: Connection, service_id: UUID
) -> None:
    del service_id
    graph, model, name, begun = await handed_off(shop, encryption, connection)
    assert begun["brief"] == "the shop answered; next, the bill"
    assert [(r["pointer"], r["tool"]) for r in begun["pointers"]] == [
        (named("result", name), "rest")
    ]
    second = config_for(bare(begun["chat"]), USER)
    await graph.aupdate_state(second, {"messages": [HumanMessage(opening("1" * 12, dict(begun)))]})
    look = step("r1", "read", reason="the shop's answer", pointer=named("result", name))
    model.replies.extend([look, AIMessage(content="read")])
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("what did the shop say?")]), second)
    assert replies((await graph.aget_state(second)).values["messages"])["r1"].startswith(
        '{"status":201'
    )


async def test_new_with_a_pointer_this_chat_never_made_is_refused(
    shop: Shop, encryption: Encryption, connection: Connection, service_id: UUID
) -> None:
    del service_id
    graph, model, _, _ = await handed_off(shop, encryption, connection)
    first = config_for("1" * 12, USER)
    model.replies.extend(
        [
            step("n2", "new", reason="x", brief="b", pointers=[named("result", "0" * 12)]),
            AIMessage(content="no"),
        ]
    )
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("again")]), first)
    assert (
        '"refusal": "malformed_call"'
        in replies((await graph.aget_state(first)).values["messages"])["n2"]
    )


async def test_a_chat_just_opened_by_new_goes_on_and_does_not_move_again(
    shop: Shop, encryption: Encryption, connection: Connection, service_id: UUID
) -> None:
    del service_id
    graph, model, _, begun = await handed_off(shop, encryption, connection)
    second = config_for(bare(begun["chat"]), USER)
    await graph.aupdate_state(second, {"messages": [HumanMessage(opening("1" * 12, dict(begun)))]})
    again = step("n3", "new", reason="as asked", brief="find the repos", pointers=[])
    model.replies.extend([again, AIMessage(content="going on here")])
    moved = InputAgentState(messages=[HumanMessage("start a new chat for the repos")])
    await graph.ainvoke(moved, second)
    answered = replies((await graph.aget_state(second)).values["messages"])["n3"]
    assert '"refusal": "not_live"' in answered
    assert "go on here" in answered


async def test_after_new_every_other_call_of_the_turn_is_refused(
    shop: Shop, encryption: Encryption, connection: Connection, service_id: UUID
) -> None:
    del service_id
    graph, model, name, _ = await handed_off(shop, encryption, connection)
    first = config_for("1" * 12, USER)
    begin = step("n4", "new", reason="done", brief="again", pointers=[named("result", name)])
    ask = step(
        "c9",
        "rest",
        reason="one more",
        citations=[named("result", "0" * 12)],
        service="shop",
        method="GET",
        endpoint="/x",
    )
    model.replies.extend([begin, ask, AIMessage(content="stopped")])
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("move on, then ask again")]), first)
    answered = replies((await graph.aget_state(first)).values["messages"])
    assert '"chat"' in answered["n4"]
    assert "the work moved to chat" in answered["c9"]


async def test_a_pointer_of_another_chat_is_read_when_its_chat_is_given(
    shop: Shop, encryption: Encryption, connection: Connection, service_id: UUID
) -> None:
    del service_id
    graph, model, name, _ = await handed_off(shop, encryption, connection)
    apart = config_for("4" * 12, USER)
    result = named("result", name)
    given = step("r5", "read", reason="its result", chat=named("chat", "1" * 12), pointer=result)
    alone = step("r6", "read", reason="its result", pointer=result)
    model.replies.extend([given, alone, AIMessage(content="read")])
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("what did it say?")]), apart)
    answered = replies((await graph.aget_state(apart)).values["messages"])
    assert answered["r5"].startswith('{"status":201')
    assert "give its chat with the pointer" in answered["r6"]


async def test_another_users_chat_reads_as_nothing_by_its_pointer_or_along_a_chain(
    shop: Shop, encryption: Encryption, connection: Connection, service_id: UUID
) -> None:
    del service_id
    graph, model, name, _ = await handed_off(shop, encryption, connection)
    theirs = config_for("2" * 12, OTHER)
    by_chat = step("r8", "read", reason="their table", chat=named("chat", "1" * 12))
    model.replies.extend([by_chat, AIMessage(content="looked")])
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("what is in that chat?")]), theirs)
    assert replies((await graph.aget_state(theirs)).values["messages"])["r8"] == "[]"
    chat, result = named("chat", "1" * 12), named("result", name)
    by_both = step("r7", "read", reason="their result", chat=chat, pointer=result)
    model.replies.extend([by_both, AIMessage(content="looked")])
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("and its result?")]), theirs)
    looked = replies((await graph.aget_state(theirs)).values["messages"])["r7"]
    assert '"refusal": "malformed_call"' in looked
    claimed = config_for("3" * 12, OTHER)
    first = HumanMessage(opening("1" * 12, {"brief": "carried on", "pointers": []}))
    await graph.aupdate_state(claimed, {"messages": [first]})
    by_pointer = step("r9", "read", reason="their result", pointer=named("result", name))
    model.replies.extend([by_pointer, AIMessage(content="looked")])
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("read it")]), claimed)
    answered = replies((await graph.aget_state(claimed)).values["messages"])["r9"]
    assert '"refusal": "malformed_call"' in answered


async def test_a_run_the_server_did_not_begin_has_no_other_chat_to_run(
    shop: Shop, encryption: Encryption, connection: Connection
) -> None:
    host = host_for(shop.app, encryption, Outcomes())
    calls = [
        step("f1", "fork", reason="apart", task="look"),
        step("j1", "join", reason="wait", chats=["a1b2c3d4e5f6"]),
        step("t1", "tell", reason="say", chat="a1b2c3d4e5f6", text="hi"),
        step("p1", "ps", reason="look"),
        step("s1", "stop", reason="enough", chats=["a1b2c3d4e5f6"]),
    ]
    model = Scripted(replies=[*calls, AIMessage(content="alone")])
    kept = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, Transaction(connection).connections, model, kept)
    config = config_for("1" * 12, USER)
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("go")]), config)
    told = replies((await graph.aget_state(config)).values["messages"])
    assert {json.loads(one)["refusal"] for one in told.values()} == {"not_live"}
    assert len(told) == len(calls)


def test_a_reply_of_blocks_with_no_words_still_gets_its_pointer() -> None:
    block: dict[str, object] = {"type": "tool_use", "id": "c1", "name": "rest", "input": {}}
    content = answered(AIMessage(content=[block])).content
    assert content[0] == block
    assert unstamp(words(content))[0] is not None


async def test_a_fold_of_a_message_not_in_the_chat_refuses(
    shop: Shop, encryption: Encryption, connection: Connection
) -> None:
    host = host_for(shop.app, encryption, Outcomes())
    gone = step("f1", "fold", reason="done", first="result#9801971717c5")
    model = Scripted(replies=[gone, AIMessage(content="could not")])
    kept = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, Transaction(connection).connections, model, kept)
    config = config_for("1" * 12, USER)
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("tidy")]), config)
    told = replies((await graph.aget_state(config)).values["messages"])
    assert "#9801971717c5 in this chat" in json.loads(told["f1"])["message"]
