"""The crossing: what a world call cites is resolved, checked by shape and judged before it runs."""

import json

import pytest
from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langchain_core.runnables import RunnableConfig

from tests.conftest import Connection, Shop
from tests.world.fakes import Outcomes, Scripted, Transaction, graph_over, host_for, step
from vasishta.agent.http.users import USER
from vasishta.agent.providers.langchain.agent import Graph
from vasishta.agent.providers.langchain.citations import Citations
from vasishta.agent.providers.langchain.pointers import Pointers, heard, unstamp
from vasishta.host import Host
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import shown
from vasishta.world.security.encryption import Encryption

CONFIG = RunnableConfig(configurable={"thread_id": "ci1"})
RETIRE = {"reason": "retire the shop", "names": ["shop"]}


@pytest.fixture
def host(shop: Shop, encryption: Encryption) -> Host:
    return host_for(shop.app, encryption, Outcomes())


def built(host: Host, connection: Connection, model: Scripted) -> Graph:
    connections = Transaction(connection).connections
    kept = [Pointers(host.config.window_tokens), Citations(host, connections, USER)]
    return graph_over(host, connections, model, kept)


async def turn(graph: Graph, text: str) -> tuple[str, dict[str, str]]:
    """One turn from the user's stamped words; their pointer, and what every tool answered."""
    first = heard(text)
    await graph.ainvoke(InputAgentState(messages=[first]), CONFIG)
    messages = (await graph.aget_state(CONFIG)).values["messages"]
    answers = {
        m.tool_call_id: unstamp(str(m.content))[1] for m in messages if isinstance(m, ToolMessage)
    }
    return f"user#{unstamp(str(first.content))[0]}", answers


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
    assert refusal(answers, "r1").startswith("cite the document you read this shop operation")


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
