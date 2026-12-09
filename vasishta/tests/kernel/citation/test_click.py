"""A call on a service cites the fetch it read the operation in, or is refused; the click after."""

import asyncio
import json
from pathlib import Path
from uuid import UUID

import pytest
from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from psycopg.types.json import Jsonb
from pydantic import ValidationError

from tests.conftest import Connection
from tests.world.fakes import (
    USER,
    Receive,
    Scope,
    Scripted,
    Send,
    Transaction,
    body_of,
    graph_over,
    host_for,
    reply,
    step,
)
from vasishta.agent.http.chat import MODEL, done
from vasishta.agent.http.events import ToolResult
from vasishta.agent.providers.langchain.agent import Graph
from vasishta.agent.providers.langchain.citations import Citations
from vasishta.agent.providers.langchain.owner import config_for
from vasishta.agent.providers.langchain.pointers import Pointers, heard, unstamp
from vasishta.agent.providers.langchain.tools import Tool, pauses
from vasishta.agent.tools.signature import SIGNATURES
from vasishta.host import Host
from vasishta.kernel.citation.impressions import Impression
from vasishta.kernel.citation.judge import UNJUDGED, Judgment
from vasishta.kernel.citation.log import Click, held_up
from vasishta.pointers import SHORT, short
from vasishta.world.security.encryption import Encryption

CONFIG = config_for("k1", USER)

CONTENT = {"summary": "List the orders", "description": "Every order.", "api": {"method": "GET"}}


async def app(scope: Scope, receive: Receive, send: Send) -> None:
    """The vendor answers every call with 200."""
    del scope
    await body_of(receive)
    await reply(send, 200, b"application/json", b'{"orders": []}')


@pytest.fixture
async def document_id(connection: Connection) -> UUID:
    """A public vendor at this machine with one document, GET /orders."""
    service = {"tool": "rest", "url": "http://localhost", "version": "1", "hash": "h"}
    cursor = await connection.execute(
        "INSERT INTO world.services (name, config, state) VALUES ('vendor', %s, 'current')"
        " RETURNING id",
        (Jsonb(service),),
    )
    row = await cursor.fetchone()
    assert row is not None
    public = Jsonb({"type": "public", "allowed_hosts": ["localhost"]})
    cursor = await connection.execute(
        "INSERT INTO world.auth (kind, config) VALUES ('api', %s) RETURNING id", (public,)
    )
    auth = await cursor.fetchone()
    assert auth is not None
    await connection.execute(
        "INSERT INTO world.service_auth (service_id, kind, auth_id) VALUES (%s, 'api', %s)",
        (row["id"], auth["id"]),
    )
    cursor = await connection.execute(
        "INSERT INTO world.documents (service_id, key, searchable, content, hitl)"
        " VALUES (%s, 'GET /orders', 'GET /orders List the orders', %s, false) RETURNING id",
        (row["id"], json.dumps(CONTENT)),
    )
    document = await cursor.fetchone()
    assert document is not None
    identifier = document["id"]
    assert isinstance(identifier, UUID)
    return identifier


@pytest.fixture
def host(encryption: Encryption, folder: Path) -> Host:
    return host_for(app, encryption, files=folder)


def bound(host: Host, connection: Connection, name: str) -> Tool:
    one = next(s for s in SIGNATURES if s.name == name)
    return Tool(host, Transaction(connection).connections, one, user_id=USER)


def crossing(host: Host, connection: Connection, model: Scripted) -> Graph:
    """A graph whose world calls cross the citations middleware, on a scripted model."""
    connections = Transaction(connection).connections
    kept = [pauses(), Pointers(host.config.window_tokens), Citations(host, connections)]
    return graph_over(host, connections, model, kept)


async def settled(host: Host) -> None:
    await asyncio.gather(*host.tasks)


async def turn(graph: Graph, model: Scripted, text: str, *replies: AIMessage) -> dict[str, str]:
    """One turn of the chat; what every tool answered so far, by call id, without the pointer."""
    model.replies.extend(replies)
    await graph.ainvoke(InputAgentState(messages=[HumanMessage(text)]), CONFIG)
    messages = (await graph.aget_state(CONFIG)).values["messages"]
    return {
        m.tool_call_id: unstamp(str(m.content))[1] for m in messages if isinstance(m, ToolMessage)
    }


async def answered(graph: Graph, call_id: str) -> ToolMessage:
    """The tool message that answered one call of this chat."""
    messages = (await graph.aget_state(CONFIG)).values["messages"]
    return next(m for m in messages if isinstance(m, ToolMessage) and m.tool_call_id == call_id)


def test_every_world_tool_carries_citations_and_no_kernel_tool_does() -> None:
    for one in SIGNATURES:
        assert ("citations" in one.shape.model_fields) is (one.traits is not None), one.name
    assert {one.name for one in SIGNATURES if one.traits is not None and one.traits.cites} == {
        "rest",
        "grpc",
        "graphql",
        "webhook",
    }


async def test_a_call_cites_a_document_of_its_service_by_id_or_is_refused(
    host: Host, connection: Connection, document_id: UUID
) -> None:
    model = Scripted(replies=[])
    graph = crossing(host, connection, model)
    on = {"service": "vendor", "method": "GET", "endpoint": "/orders"}
    blind = step("c1", "rest", reason="list", **on)
    answers = await turn(graph, model, "list", blind, AIMessage("no"))
    assert "cite the document you read this vendor operation in" in answers["c1"]
    unknown = step("c2", "rest", reason="list", citations=["document#" + "0" * SHORT], **on)
    answers = await turn(graph, model, "again", unknown, AIMessage("no"))
    assert "names nothing: not in view, not a memory, not a document" in answers["c2"]
    good = step("c3", "rest", reason="list", citations=[f"document#{short(document_id)}"], **on)
    answers = await turn(graph, model, "once more", good, AIMessage("done"))
    assert '"status":200' in answers["c3"]
    elsewhere = {**on, "service": "other"}
    wrong = step(
        "c4", "rest", reason="list", citations=[f"document#{short(document_id)}"], **elsewhere
    )
    answers = await turn(graph, model, "elsewhere", wrong, AIMessage("no"))
    assert "cite the document you read this other operation in" in answers["c4"]


async def test_the_tool_alone_runs_the_call_and_says_how_it_went(
    host: Host, connection: Connection, document_id: UUID
) -> None:
    """The tool cannot see the window; what the call cites is the crossing's to read and log."""
    del document_id
    rest = bound(host, connection, "rest")
    text, shown = await rest.invoke(
        reason="list the orders",
        citations=["document#" + "a" * SHORT],
        service="vendor",
        method="GET",
        endpoint="/orders",
    )
    assert json.loads(text)["status"] == 200
    assert shown == {"outcome": "200", "status": 200}
    assert not host.tasks
    assert await Click.of(connection, "") == []


async def listed(graph: Graph, model: Scripted, document_id: UUID) -> list[str]:
    """A rest call citing the document it read the operation in and the user's ask; both cited."""
    asked_for = heard("list the orders")
    cited = [f"document#{short(document_id)}", f"user#{unstamp(str(asked_for.content))[0]}"]
    on = {"service": "vendor", "method": "GET", "endpoint": "/orders"}
    call = step("c1", "rest", reason="list", citations=cited, **on)
    model.replies.extend([call, AIMessage(content="listed")])
    await graph.ainvoke(InputAgentState(messages=[asked_for]), CONFIG)
    return cited


async def test_a_cited_document_leaves_one_click_and_the_judgment_on_the_result(
    host: Host, connection: Connection, document_id: UUID
) -> None:
    model = Scripted(replies=[])
    graph = crossing(host, connection, model)
    cited = await listed(graph, model, document_id)
    await settled(host)
    (row,) = await Click.of(connection, "k1")
    assert (row.call_id, row.tool, row.service, row.key) == ("c1", "rest", "vendor", "GET /orders")
    assert (row.user_id, row.support, row.status) == (USER, "unjudged", 200)
    assert (row.search_call_id, row.position) == (None, None)
    held = (await answered(graph, "c1")).artifact
    assert isinstance(held, dict)
    links = held["judgment"]["links"]
    assert [(one["pointer"], one["question"], one["answer"]) for one in links] == [
        (cited[1], "ask", "unjudged")
    ]


async def test_a_search_leaves_what_it_showed_and_the_click_points_back_at_it(
    host: Host, connection: Connection, document_id: UUID
) -> None:
    model = Scripted(replies=[])
    graph = crossing(host, connection, model)
    look = step("s1", "search", reason="see what the vendor does", citations=[], query="vendor")
    answers = await turn(graph, model, "what can the vendor do", look, AIMessage("found"))
    assert '"side":"listing"' in answers["s1"]
    assert '"shown":0,"used":0' in answers["s1"]
    await settled(host)
    (seen,) = await Impression.of(connection, "k1")
    assert (seen.user_id, seen.call_id, seen.query, seen.side) == (USER, "s1", "vendor", "listing")
    assert (seen.service, seen.key, seen.position, seen.score) == ("vendor", "GET /orders", 1, 0.0)
    held = (await answered(graph, "s1")).artifact
    assert held == {"outcome": "answered", "status": None, "judgment": None}
    await listed(graph, model, document_id)
    await settled(host)
    (row,) = await Click.of(connection, "k1")
    assert (row.user_id, row.search_call_id, row.position) == (USER, "s1", 1)


async def test_a_citing_call_without_a_citation_is_refused_before_it_runs(
    host: Host, connection: Connection, document_id: UUID
) -> None:
    del document_id
    rest = bound(host, connection, "rest")
    with pytest.raises(ValidationError):
        await rest.invoke(reason="list", service="vendor", method="GET", endpoint="/orders")
    assert not host.tasks


def test_a_tool_message_carries_the_judgment_onto_the_event() -> None:
    judged = Judgment(support="partly", probability=0.6, arguments_follow=0.4)
    went = {"outcome": "200", "status": 200, "judgment": judged.model_dump()}
    message = ToolMessage("abc", tool_call_id="call_1", name="rest", artifact=went)
    (event,) = done(MODEL, {"messages": [message]})
    assert isinstance(event, ToolResult)
    assert (event.id, event.judgment) == ("call_1", judged)
    plain = ToolMessage("abc", tool_call_id="call_2", name="rest", artifact={"outcome": "answered"})
    (bare,) = done(MODEL, {"messages": [plain]})
    assert isinstance(bare, ToolResult)
    assert bare.judgment is None


def test_a_click_holds_up_when_the_judge_is_not_against_it_and_the_world_did_not_refuse() -> None:
    assert held_up(UNJUDGED, "200", 200)
    assert held_up(UNJUDGED, "exit 0", None)
    assert held_up(UNJUDGED, "answered", None)
    assert not held_up(UNJUDGED, "404", 404)
    assert not held_up(UNJUDGED, "exit 1", None)
    assert not held_up(UNJUDGED, "credential_missing", None)
    assert not held_up(UNJUDGED.model_copy(update={"support": "does_not"}), "200", 200)
    assert held_up(UNJUDGED.model_copy(update={"support": "partly"}), "200", 200)
