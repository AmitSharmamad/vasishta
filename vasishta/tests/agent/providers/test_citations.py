"""The crossing: what a world call cites is resolved, checked by shape and judged before it runs."""

import json
from uuid import UUID

import pytest
from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command
from pydantic import JsonValue

from tests.conftest import Connection, Shop
from tests.kernel.judge.server import Vendor, answering, pinned, serving
from tests.world.fakes import USER, Outcomes, Scripted, Transaction, graph_over, host_for, step
from vasishta.agent.providers.langchain.agent import Graph
from vasishta.agent.providers.langchain.citations import BY_NAME, Citations, reply_of, split
from vasishta.agent.providers.langchain.owner import config_for
from vasishta.agent.providers.langchain.pointers import Pointers, heard, unstamp
from vasishta.agent.providers.langchain.process import forked
from vasishta.host import Host
from vasishta.kernel.citation.judge import label
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import shown
from vasishta.world.security.encryption import Encryption

CONFIG = config_for("ci1", USER)
RETIRE = {"reason": "retire the shop", "names": ["shop"]}


@pytest.fixture
def host(shop: Shop, encryption: Encryption) -> Host:
    return host_for(shop.app, encryption, Outcomes())


def built(host: Host, connection: Connection, model: Scripted) -> Graph:
    connections, saver = Transaction(connection).connections, InMemorySaver()
    kept = [Pointers(host.config.window_tokens), Citations(host, connections, saver)]
    return graph_over(host, connections, model, kept, saver)


async def answered(graph: Graph) -> dict[str, str]:
    """What every tool answered so far in the chat, by call id."""
    messages = (await graph.aget_state(CONFIG)).values["messages"]
    return {
        m.tool_call_id: unstamp(str(m.content))[1] for m in messages if isinstance(m, ToolMessage)
    }


async def turn(graph: Graph, text: str) -> tuple[str, dict[str, str]]:
    """One turn from the user's stamped words; their pointer, and what every tool answered."""
    first = heard(text)
    await graph.ainvoke(InputAgentState(messages=[first]), CONFIG)
    return f"user#{unstamp(str(first.content))[0]}", await answered(graph)


def refusal(answers: dict[str, str], call_id: str) -> str:
    return str(json.loads(answers[call_id])["message"])


async def test_a_world_change_cites_the_users_message_or_a_memory_or_is_refused(
    host: Host, connection: Connection
) -> None:
    model = Scripted(replies=[step("c1", "uninstall", **RETIRE), AIMessage(content="no")])
    graph = built(host, connection, model)
    asked, answers = await turn(graph, "tidy up")
    assert refusal(answers, "c1").startswith("nothing of the user's asks for this call")
    model.replies.extend([step("s1", "search", reason="look", query="shop"), AIMessage("seen")])
    await turn(graph, "what is there")
    messages = (await graph.aget_state(CONFIG)).values["messages"]
    page = f"result#{unstamp(str(messages[-2].content))[0]}"
    model.replies.extend([step("c2", "uninstall", citations=[page], **RETIRE), AIMessage("no")])
    _, answers = await turn(graph, "go on")
    assert refusal(answers, "c2").startswith("nothing of the user's asks for this call")
    gone = step("c3", "uninstall", citations=["memory#9801971717c5"], **RETIRE)
    model.replies.extend([gone, AIMessage("no")])
    _, answers = await turn(graph, "again")
    nothing = "memory#9801971717c5 names nothing: not in view, not a memory, not a document"
    assert refusal(answers, "c3") == nothing
    model.replies.extend([step("c4", "uninstall", citations=[asked], **RETIRE), AIMessage("done")])
    _, answers = await turn(graph, "please")
    (outcome,) = json.loads(answers["c4"])
    assert outcome["refusal"] == "unknown_service"  # it ran: the shop was never installed


async def test_a_call_on_a_service_cites_the_fetch_it_read_the_operation_in(
    host: Host, connection: Connection
) -> None:
    look = {"service": "shop", "method": "GET", "endpoint": "/me"}
    model = Scripted(replies=[AIMessage(content="first a word")])
    graph = built(host, connection, model)
    asked, _ = await turn(graph, "who am I at the shop?")
    blind = step("r1", "rest", reason="ask the shop", citations=[asked], **look)
    model.replies.extend([blind, AIMessage("no")])
    _, answers = await turn(graph, "go")
    assert refusal(answers, "r1").startswith("cite the document you read this call in")


async def test_a_memory_cited_stands_for_the_user_and_the_judgment_rides_the_result(
    host: Host, connection: Connection
) -> None:
    kept = await Memory.write(
        connection, USER, "procedure", "retire the shop on Fridays", [1.0] * 8
    )
    standing = step("c1", "uninstall", citations=[shown("memory", kept.id)], **RETIRE)
    model = Scripted(replies=[standing, AIMessage(content="done")])
    graph = built(host, connection, model)
    await graph.ainvoke(InputAgentState(messages=[HumanMessage("Friday")]), CONFIG)
    messages = (await graph.aget_state(CONFIG)).values["messages"]
    answered = next(m for m in messages if isinstance(m, ToolMessage) and m.tool_call_id == "c1")
    (outcome,) = json.loads(unstamp(str(answered.content))[1])
    assert outcome["refusal"] == "unknown_service"  # it ran, on the memory
    held = answered.artifact
    assert isinstance(held, dict)
    assert (held["outcome"], held["status"]) == ("answered", None)
    links = [(one["question"], one["answer"]) for one in held["judgment"]["links"]]
    assert links == [("instructs", "unjudged"), ("needed", "unjudged")]


async def test_a_call_the_judge_refuses_keeps_the_judgment_on_its_refusal(
    shop: Shop, encryption: Encryption, connection: Connection
) -> None:
    kept = await Memory.write(connection, USER, "fact", "the shop sells hats", [1.0] * 8)
    pointer = shown("memory", kept.id)
    numbers = {"reason": 0.9, label("instructs", pointer): 0.1, label("needed", pointer): 0.8}
    call = step("c1", "uninstall", citations=[pointer], **RETIRE)
    model = Scripted(replies=[call, AIMessage(content="no")])
    async with serving(Vendor(200, answering(numbers))) as port:
        host = host_for(shop.app, encryption, judge=pinned("jev", port))
        graph = built(host, connection, model)
        await graph.ainvoke(InputAgentState(messages=[HumanMessage("hello")]), CONFIG)
    assert refusal(await answered(graph), "c1") == (
        f"{pointer} does not ask for this call: ask the user"
    )
    messages = (await graph.aget_state(CONFIG)).values["messages"]
    refused = next(m for m in messages if isinstance(m, ToolMessage) and m.tool_call_id == "c1")
    judgment = refused.artifact["judgment"]
    assert judgment["reason_strength"] == 0.9
    links = [(one["question"], one["answer"], one["strength"]) for one in judgment["links"]]
    assert links == [("instructs", "fails", 0.1), ("needed", "holds", 0.8)]


def chains(vendor: Vendor) -> list[JsonValue]:
    """The chain in each ask that carried one, in the order they were asked."""
    found = []
    for asked in vendor.seen:
        assert isinstance(asked.body, dict)
        state = asked.body["state"]
        assert isinstance(state, dict)
        if "chain_so_far" in state:
            found.append(state["chain_so_far"])
    return found


async def test_the_judge_reads_a_step_after_all_that_happened_the_parent_chat_first(
    shop: Shop, encryption: Encryption, connection: Connection
) -> None:
    parent, child = config_for("a" * 12, USER), config_for("c" * 12, USER)
    brief = forked("a" * 12, "b" * 12, "look for hats", [])
    first = step("s1", "search", reason="find the hats", query="hats")
    second = step("s2", "search", reason="look once more", query="hats")
    model = Scripted(replies=[AIMessage("a forked chat will look"), first, second, AIMessage("no")])
    vendor = Vendor(200, answering({"step": 0.2}))
    async with serving(vendor) as port:
        host = host_for(shop.app, encryption, judge=pinned("jev", port))
        graph = built(host, connection, model)
        await graph.ainvoke(InputAgentState(messages=[heard("do we sell hats?")]), parent)
        await graph.ainvoke(InputAgentState(messages=[heard(brief)]), child)
    messages = (await graph.aget_state(child)).values["messages"]
    found = next(m for m in messages if isinstance(m, ToolMessage) and m.tool_call_id == "s1")
    before = [
        {"user_said": "do we sell hats?"},
        {"agent_answered": "a forked chat will look"},
        {"user_said": brief},
    ]
    came_back = unstamp(str(found.content))[1]
    after = [*before, {"step": "find the hats", "came_back": came_back}]
    assert chains(vendor) == [before, after]
    judgment = found.artifact["judgment"]
    assert (judgment["step"], judgment["step_strength"]) == ("fails", 0.2)


async def document(connection: Connection, service_id: UUID, key: str, *, hitl: bool) -> str:
    """One more operation of the shop, as the model cites it."""
    cursor = await connection.execute(
        "INSERT INTO world.documents (service_id, key, searchable, content, hitl)"
        " VALUES (%s, %s, %s, %s, %s) RETURNING id",
        (service_id, key, key, json.dumps({"summary": f"Calls {key}"}), hitl),
    )
    row = await cursor.fetchone()
    assert row is not None
    return shown("document", row["id"])


def decided(*, approve: bool) -> Command[object]:
    """The resume as the chat sends it for LangChain's own pause shape."""
    return Command(resume={"decisions": [{"type": "approve" if approve else "reject"}]})


async def test_a_call_resting_on_a_flagged_document_holds_until_the_user_decides(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    make = await document(connection, service_id, "POST /x", hitl=True)
    model = Scripted(replies=[AIMessage(content="first a word")])
    graph = built(host, connection, model)
    asked, _ = await turn(graph, "make one at the shop")
    write = {"service": "shop", "method": "POST", "endpoint": "/x", "citations": [asked, make]}
    model.replies.append(step("w1", "rest", reason="make one", **write))
    _, answers = await turn(graph, "go")
    assert "w1" not in answers
    (pause,) = (await graph.aget_state(CONFIG)).tasks[0].interrupts
    (request,) = pause.value["action_requests"]
    assert (request["name"], request["args"]["endpoint"]) == ("rest", "/x")
    assert request["description"] == "Calls POST /x"  # the summary of the document that asks
    model.replies.append(AIMessage("not then"))
    await graph.ainvoke(decided(approve=False), CONFIG)
    assert refusal(await answered(graph), "w1") == "the user declined this call"
    model.replies.extend([step("w2", "rest", reason="make one", **write), AIMessage("made")])
    await turn(graph, "do it anyway")
    await graph.ainvoke(decided(approve=True), CONFIG)
    assert json.loads((await answered(graph))["w2"])["status"] == 201  # it ran, once approved


async def test_a_call_resting_on_an_unflagged_document_runs_without_a_pause(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    look = await document(connection, service_id, "GET /y", hitl=False)
    model = Scripted(replies=[AIMessage(content="first a word")])
    graph = built(host, connection, model)
    asked, _ = await turn(graph, "look at the shop")
    read = {"service": "shop", "method": "GET", "endpoint": "/y", "citations": [asked, look]}
    model.replies.extend([step("r1", "rest", reason="look", **read), AIMessage("seen")])
    _, answers = await turn(graph, "go")
    assert (await graph.aget_state(CONFIG)).tasks == ()
    assert json.loads(answers["r1"])["status"] == 201


async def test_with_hitl_off_a_flagged_call_the_judge_is_against_runs_and_keeps_its_score(
    shop: Shop, encryption: Encryption, connection: Connection, service_id: UUID
) -> None:
    make = await document(connection, service_id, "POST /x", hitl=True)
    model = Scripted(replies=[AIMessage(content="first a word")])
    async with serving(Vendor(200, answering({"reason": 0.1}))) as port:
        host = host_for(shop.app, encryption, judge=pinned("jev", port), hitl=False)
        graph = built(host, connection, model)
        asked, _ = await turn(graph, "make one at the shop")
        write = {"service": "shop", "method": "POST", "endpoint": "/x", "citations": [asked, make]}
        model.replies.extend([step("w1", "rest", reason="x", **write), AIMessage("made")])
        _, answers = await turn(graph, "go")
    assert json.loads(answers["w1"])["status"] == 201
    messages = (await graph.aget_state(CONFIG)).values["messages"]
    ran = next(m for m in messages if isinstance(m, ToolMessage))
    assert ran.artifact["judgment"]["reason"] == "fails"


def test_a_call_that_does_not_fit_is_not_read_and_one_no_reply_made_has_none() -> None:
    uninstall = BY_NAME["uninstall"]
    assert split(uninstall, {"names": ["shop"]}) is None
    assert split(None, {}) is None
    assert reply_of([HumanMessage("hi"), AIMessage(content="hello")], "c1") == ""
