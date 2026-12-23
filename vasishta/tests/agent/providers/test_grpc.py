"""A gRPC call as the agent makes it: cited, approved by the user, run, and logged as it went."""

import asyncio
import json
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AIMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command

from tests.conftest import Connection
from tests.world.fakes import (
    USER,
    Embedder,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    step,
)
from tests.world.protocols.grpc.notes import PUBLIC, Vendor, serving, spec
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
ECHO = {"service": "notes", "method": "notes.Notes/Echo"}


@pytest.fixture
def vendor() -> Vendor:
    return Vendor()


@pytest.fixture
async def url(vendor: Vendor) -> AsyncIterator[str]:
    async with serving(vendor) as (_, url):
        yield url


@pytest.fixture
def host(encryption: Encryption, folder: Path) -> Host:
    return host_for(Embedder().app, encryption, files=folder, judge=None)


async def document(host: Host, connection: Connection, url: str) -> str:
    """The notes service installed; its Echo document, as the model cites it."""
    (host.config.files / "spec.json").write_bytes(spec(url, PUBLIC))
    batch = InstallCall(specs=[Spec(name="notes", file="/files/spec.json")], tool="grpc")
    await install(host, connection, USER, batch)
    service = await Service.get(connection, "notes")
    held = await Document.for_service(connection, service.id)
    return shown("document", next(one.id for one in held if one.key == ECHO["method"]))


async def answer(graph: Graph, call_id: str) -> ToolMessage:
    messages = (await graph.aget_state(CONFIG)).values["messages"]
    return next(m for m in messages if isinstance(m, ToolMessage) and m.tool_call_id == call_id)


async def test_a_call_waits_for_the_user_then_runs_and_only_a_success_is_a_click(
    host: Host, connection: Connection, vendor: Vendor, url: str
) -> None:
    echo = await document(host, connection, url)
    connections = Transaction(connection).connections
    kept = [Pointers(host.config.window_tokens), Citations(host, connections, InMemorySaver())]
    model = Scripted(replies=[])
    graph = graph_over(host, connections, model, kept)
    for call_id, name, outcome in (("c1", "hello", "answered"), ("c2", "nowhere", "NOT_FOUND")):
        asked = heard("say it at notes")
        user = f"user#{unstamp(str(asked.content))[0]}"
        said = {**ECHO, "message": {"name": name}, "reason": "say it"}
        blind = step(f"{call_id}-blind", "grpc", citations=[echo], **said)
        cited = step(call_id, "grpc", citations=[user, echo], **said)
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
    assert clicks == [("c1", "grpc")]
