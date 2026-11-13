"""The search page: the user's ranking with each hit's uses, and the measure of search for them."""

from pathlib import Path
from uuid import UUID

import httpx
import pytest

from tests.conftest import Connection, Shop
from tests.world.fakes import (
    OTHER,
    USER,
    Outcomes,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    signed_in,
)
from vasishta.agent.http.server import application
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.host import Host
from vasishta.kernel.citation.check import Document
from vasishta.kernel.citation.judge import UNJUDGED
from vasishta.kernel.citation.log import Click
from vasishta.pointers import shown
from vasishta.world.security.encryption import Encryption


@pytest.fixture
def host(shop: Shop, encryption: Encryption, folder: Path) -> Host:
    return host_for(shop.app, encryption, Outcomes(), files=folder)


@pytest.fixture
async def client(host: Host, connection: Connection) -> httpx.AsyncClient:
    connections = Transaction(connection).connections
    kept = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, Scripted(replies=[]), kept)
    return await signed_in(application(host, connections, graph))


async def test_the_page_shows_each_hits_uses_for_this_user_alone(
    client: httpx.AsyncClient, connection: Connection, service_id: UUID
) -> None:
    cursor = await connection.execute(
        "SELECT id FROM world.documents WHERE service_id = %s", (service_id,)
    )
    row = await cursor.fetchone()
    assert row is not None
    found = (await client.get("/search?q=shop")).json()
    assert (found["side"], found["used"], found["hits"][0]["used"]) == ("listing", {}, 0)
    document = Document(id=row["id"], service="shop", key="GET /x", content="{}", hitl=False)
    await Click.write(connection, USER, "h1", "c1", "rest", ([document], UNJUDGED, 200))
    await Click.write(connection, OTHER, "o1", "c2", "rest", ([document], UNJUDGED, 200))
    found = (await client.get("/search?q=shop")).json()
    assert found["used"] == {shown("document", row["id"]): 1}
    assert (found["hits"][0]["used"], found["hits"][0]["shown"]) == (1, 0)


async def test_the_measure_counts_the_users_searches_and_clicks(
    client: httpx.AsyncClient, connection: Connection, service_id: UUID
) -> None:
    del service_id
    document = Document(id=UUID(int=7), service="shop", key="GET /x", content="{}", hitl=False)
    await Click.write(connection, USER, "h1", "c1", "rest", ([document], UNJUDGED, 200))
    await Click.write(connection, OTHER, "o1", "c2", "rest", ([document], UNJUDGED, 200))
    assert (await client.get("/search/measure")).json() == {
        "searches": 0,
        "clicks": 1,
        "after_search": 0,
        "first_place": 0,
        "mean_position": None,
        "followed": 0,
    }


async def test_a_services_documents_list_by_key_and_an_unknown_name_lists_none(
    client: httpx.AsyncClient, connection: Connection, service_id: UUID
) -> None:
    cursor = await connection.execute(
        "SELECT id, key FROM world.documents WHERE service_id = %s ORDER BY key", (service_id,)
    )
    rows = await cursor.fetchall()
    listed = (await client.get("/services/shop/documents")).json()
    assert listed == [{"id": shown("document", row["id"]), "key": row["key"]} for row in rows]
    assert (await client.get("/services/nothing/documents")).json() == []
