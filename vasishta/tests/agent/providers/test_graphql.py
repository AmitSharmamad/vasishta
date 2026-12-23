"""A GraphQL call as the agent makes it: cited, approved by the user, run, and logged as it went."""

import asyncio
import json
from pathlib import Path

import pytest
from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AIMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command

from tests.conftest import Connection
from tests.world.fakes import (
    USER,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    step,
)
from tests.world.protocols.graphql.notes import Vendor, service_file
from vasishta.agent.providers.langchain.agent import Graph
from vasishta.agent.providers.langchain.citations import Citations
from vasishta.agent.providers.langchain.owner import config_for
from vasishta.agent.providers.langchain.pointers import Pointers, heard, unstamp
from vasishta.agent.tools.world.install import install
from vasishta.host import Host
from vasishta.pointers import shown
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.document import Document
from vasishta.world.services.install import InstallCall, Spec
from vasishta.world.services.service import Service

CONFIG = config_for("g1", USER)
KEEP = "mutation($name: String!) { keep(note: {name: $name}) { name } }"
REFUSED = "mutation($name: String!) { keep(nota: {name: $name}) { name } }"


@pytest.fixture
def vendor() -> Vendor:
    return Vendor()


@pytest.fixture
def host(vendor: Vendor, encryption: Encryption, folder: Path) -> Host:
    return host_for(vendor.app, encryption, files=folder, judge=None)


async def document(host: Host, connection: Connection) -> str:
    """The notes service installed; its keep document, as the model cites it."""
    (host.config.files / "spec.json").write_text(service_file())
    batch = InstallCall(specs=[Spec(name="notes", file="/files/spec.json")], tool="graphql")
    await install(host, connection, USER, batch)
    service = await Service.get(connection, "notes")
    held = await Document.for_service(connection, service.id)
    return shown("document", next(one.id for one in held if one.key == "mutation keep"))


async def answer(graph: Graph, call_id: str) -> ToolMessage:
    messages = (await graph.aget_state(CONFIG)).values["messages"]
    return next(m for m in messages if isinstance(m, ToolMessage) and m.tool_call_id == call_id)


async def test_a_call_waits_for_the_user_then_runs_and_only_a_success_is_a_click(
    host: Host, connection: Connection, vendor: Vendor
) -> None:
    keep = await document(host, connection)
    connections = Transaction(connection).connections
    kept = [Pointers(host.config.window_tokens), Citations(host, connections, InMemorySaver())]
    model = Scripted(replies=[])
    graph = graph_over(host, connections, model, kept)
    for call_id, query, outcome in (("c1", KEEP, "answered"), ("c2", REFUSED, "failed")):
        asked = heard("keep a at notes")
        user = f"user#{unstamp(str(asked.content))[0]}"
        said = {"service": "notes", "query": query, "variables": {"name": "a"}, "reason": "keep it"}
        blind = step(f"{call_id}-blind", "graphql", citations=[keep], **said)
        cited = step(call_id, "graphql", citations=[user, keep], **said)
        model.replies.extend([blind, cited, AIMessage("done")])
        before = len(vendor.seen)
        await graph.ainvoke(InputAgentState(messages=[asked]), CONFIG)
        unasked = str((await answer(graph, f"{call_id}-blind")).content)
        assert "nothing of the user's asks for this call" in unasked
        assert len(vendor.seen) == before  # held: nothing is sent until the user approves
        await graph.ainvoke(Command(resume={"decisions": [{"type": "approve"}]}), CONFIG)
        await asyncio.gather(*host.tasks)
        ran = await answer(graph, call_id)
        assert ran.artifact["outcome"] == outcome
        assert json.loads(unstamp(str(ran.content))[1])["elapsed_ms"] >= 0
    cursor = await connection.execute("SELECT call_id, tool FROM agent.click_log")
    clicks = [(row["call_id"], row["tool"]) for row in await cursor.fetchall()]
    assert clicks == [("c1", "graphql")]
