"""The tools over HTTP: each one's shape, a call run, one held for the user, and what refuses."""

from uuid import UUID

import httpx
import pytest

from tests.conftest import Connection
from tests.world.fakes import Embedder, Scripted, Transaction, graph_over, host_for, signed_in
from vasishta.agent.http.server import application
from vasishta.agent.tools.signature import SIGNATURES
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.service import Service

REMOVE = {"reason": "the shop is retired", "names": ["shop"]}


@pytest.fixture
async def client(encryption: Encryption, connection: Connection) -> httpx.AsyncClient:
    host = host_for(Embedder().app, encryption)
    connections = Transaction(connection).connections
    graph = graph_over(host, connections, Scripted(replies=[]), [])
    return await signed_in(application(host, connections, graph))


async def test_every_tool_is_listed_and_no_shape_asks_for_citations(
    client: httpx.AsyncClient,
) -> None:
    listed = (await client.get("/tools")).json()
    assert [one["name"] for one in listed] == [one.name for one in SIGNATURES]
    for one in listed:
        assert "citations" not in one["shape"]["properties"]
        assert "citations" not in one["shape"]["required"]


async def test_a_call_runs_and_one_that_is_no_call_refuses(
    client: httpx.AsyncClient, service_id: UUID
) -> None:
    del service_id
    asked = {"reason": "look", "service": "shop", "keys": ["GET /x"]}
    (read,) = (await client.post("/tools/fetch", json=asked)).json()
    assert read["summary"] == "Who am I"
    half = await client.post("/tools/fetch", json={"reason": "look"})
    assert (half.status_code, half.json()["refusal"]) == (422, "malformed_call")
    nothing = await client.post("/tools/nothing", json={})
    assert (nothing.status_code, nothing.json()["refusal"]) == (404, "unknown_service")


async def test_a_confirming_call_waits_for_the_user_and_goes_as_they_decide(
    client: httpx.AsyncClient, connection: Connection, service_id: UUID
) -> None:
    del service_id
    held = await client.post("/tools/uninstall", json=REMOVE)
    assert (held.status_code, held.json()["call"]) == (202, {"names": ["shop"]})
    path = f"/tools/pending/{held.json()['pending']}"
    rejected = await client.post(path, json={"approve": False})
    assert rejected.json() == {"rejected": held.json()["pending"], "tool": "uninstall"}
    assert (await client.post(path, json={"approve": True})).status_code == 404
    assert len(await Service.installed(connection)) == 1
    again = (await client.post("/tools/uninstall", json=REMOVE)).json()["pending"]
    (removed,) = (await client.post(f"/tools/pending/{again}", json={"approve": True})).json()
    assert removed["removed"] is True
    assert await Service.installed(connection) == []
