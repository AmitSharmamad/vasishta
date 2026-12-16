"""Every user begins with the seeds in memories.json, written as theirs when they are made."""

import httpx
import pytest
from fastapi import FastAPI

from tests.conftest import Connection, Shop
from tests.world.fakes import (
    ACCOUNT,
    Embedder,
    Outcomes,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    signed_in,
    unheard,
)
from vasishta.agent.http.accounts import made_at_boot
from vasishta.agent.http.seeds import SEEDS
from vasishta.agent.http.server import application
from vasishta.agent.http.users import Named
from vasishta.host import Host
from vasishta.world.security.encryption import Encryption

THIRD = {"username": "third@example.test", "name": "third", "password": ACCOUNT["password"]}
OPENS = "When the user asks for something a service would do, look before you ask"


@pytest.fixture
async def nobody(connection: Connection) -> None:
    """The users' table empty, as a deployment is before its admin."""
    await connection.execute("DELETE FROM agent.users")


def app_on(host: Host, connection: Connection) -> FastAPI:
    connections = Transaction(connection).connections
    return application(host, connections, graph_over(host, connections, Scripted(replies=[]), []))


def bare(app: FastAPI) -> httpx.AsyncClient:
    transport = httpx.ASGITransport(app=app)
    return httpx.AsyncClient(transport=transport, base_url="http://agent")


@pytest.mark.usefixtures("nobody")
async def test_the_admin_and_each_added_user_begin_with_the_seeds(
    encryption: Encryption, connection: Connection
) -> None:
    embedder = Embedder()
    host = host_for(embedder.app, encryption, Outcomes())
    app = app_on(host, connection)
    assert SEEDS[0].body.startswith(OPENS)
    assert (await bare(app).post("/setup", json=ACCOUNT)).status_code == 200
    admin = await signed_in(app)
    listed = (await admin.get("/memories")).json()
    assert [(m["kind"], m["body"]) for m in listed] == [(s.kind, s.body) for s in SEEDS]
    assert embedder.seen == [[s.body for s in SEEDS]]
    assert (await admin.post("/users", json=THIRD)).status_code == 200
    third = await signed_in(app, THIRD)
    assert [m["body"] for m in (await third.get("/memories")).json()] == [s.body for s in SEEDS]


@pytest.mark.usefixtures("nobody")
async def test_sign_up_refuses_while_the_embedder_does_not_answer(
    shop: Shop, encryption: Encryption, connection: Connection
) -> None:
    deaf = host_for(shop.app, encryption, Outcomes())  # the shop answers /v1/embeddings with 401
    app = app_on(deaf, connection)
    refused = await bare(app).post("/setup", json=ACCOUNT)
    assert refused.json()["refusal"] == "unreachable"


@pytest.mark.usefixtures("nobody")
async def test_at_boot_the_admin_is_made_unsown_while_the_embedder_does_not_answer(
    encryption: Encryption, connection: Connection
) -> None:
    deaf = host_for(unheard, encryption, Outcomes())
    await made_at_boot(deaf, Transaction(connection).connections)
    (made,) = await Named.listed(connection)
    assert made.username == ACCOUNT["username"]
    cursor = await connection.execute("SELECT count(*) FROM agent.memories")
    assert await cursor.fetchone() == {"count": 0}
