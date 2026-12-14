"""A document the user's calls rested on after a search like this one is lifted; nothing else is."""

import json
from dataclasses import dataclass, field
from pathlib import Path

import psycopg
import pytest
from psycopg.rows import DictRow
from pydantic_core import to_json

from tests.world.fakes import OTHER, USER, Embedder, host_for, vector
from tests.world.services.test_search import documents
from vasishta.agent.tools.world.install import install
from vasishta.host import Host
from vasishta.kernel.citation.check import Document
from vasishta.kernel.citation.impressions import Impression
from vasishta.kernel.citation.judge import UNJUDGED
from vasishta.kernel.citation.log import Click
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.install import InstallCall, Spec
from vasishta.world.services.search.call import SearchCall
from vasishta.world.services.search.search import MOST, rank

Connection = psycopg.AsyncConnection[DictRow]
SHOP = {
    "openapi": "3.1.0",
    "info": {"version": "1"},
    "servers": [{"url": "https://api.example.test"}],
    "paths": {
        "/orders": {"get": {"summary": "List the orders of a customer"}},
        "/orders/{id}/refund": {"post": {"summary": "Refund an order to the customer"}},
        "/warehouses": {"get": {"summary": "List warehouses and their stock"}},
    },
}
ASKING = SearchCall(query="list the orders", services=["shop"], limit=3)


@dataclass
class Named:
    """A past that names these documents, and keeps what it was asked with."""

    documents: set[tuple[str, str]] = field(default_factory=set)
    asked: list[list[float]] = field(default_factory=list)

    async def lifted(self, query: list[float]) -> set[tuple[str, str]]:
        self.asked.append(query)
        return self.documents


@pytest.fixture
async def host(connection: Connection, encryption: Encryption, folder: Path) -> Host:
    (folder / "shop.json").write_text(json.dumps(SHOP))
    host = host_for(Embedder().app, encryption, files=folder)
    specs = [Spec(name="shop", file="/files/shop.json")]
    await install(host, connection, USER, InstallCall(specs=specs, tool="rest"))
    return host


async def test_what_the_past_names_is_lifted_a_quarter_and_nothing_else_moves(
    host: Host, connection: Connection
) -> None:
    plain = await rank(host, connection, ASKING)
    first, last = plain.hits[0], plain.hits[-1]
    past = Named({(last.service, last.key)})
    lifted = await rank(host, connection, ASKING, None, past.lifted)
    assert past.asked == [vector(ASKING.query)]
    by_key = {hit.key: hit for hit in lifted.hits}
    assert by_key[last.key].score == pytest.approx(last.score * MOST, abs=1e-5)
    assert by_key[first.key].score == pytest.approx(first.score, abs=1e-5)
    scores = [hit.score for hit in lifted.hits]
    assert scores == sorted(scores, reverse=True)


async def test_the_query_vector_goes_to_the_log_and_never_to_the_model(
    host: Host, connection: Connection
) -> None:
    found = await rank(host, connection, ASKING)
    assert found.vector == vector(ASKING.query)
    assert b"vector" not in to_json(found)
    assert "vector" not in found.model_dump()


@pytest.mark.parametrize("query", ['"refund an order"', "shop"])
async def test_a_literal_query_and_a_listing_ask_nothing_of_the_past(
    host: Host, connection: Connection, query: str
) -> None:
    past = Named()
    found = await rank(host, connection, SearchCall(query=query), None, past.lifted)
    assert (found.vector, past.asked) == (None, [])


async def test_the_tool_lifts_what_this_users_call_rested_on_after_the_same_search(
    host: Host, connection: Connection
) -> None:
    before = await documents(host, connection, USER, ASKING)
    last = before.hits[-1]
    assert before.vector is not None
    page = [(last.service, last.key, 3, last.score)]
    await Impression.write(connection, USER, "k1", "s1", ASKING.query, "dense", page)
    model = host.config.embedder.model
    await Impression.asked(connection, USER, "k1", "s1", model, before.vector)
    document = Document(id=last.id, service=last.service, key=last.key, content="{}", hitl=False)
    seen = {(last.service, last.key): ("s1", 3)}
    await Click.write(connection, USER, "k1", "c1", "rest", ([document], UNJUDGED, 200), seen)
    after = await documents(host, connection, USER, ASKING)
    assert {hit.key: hit.score for hit in after.hits}[last.key] == pytest.approx(
        last.score * MOST, abs=1e-5
    )
    others = await documents(host, connection, OTHER, ASKING)
    assert [(hit.key, hit.score) for hit in others.hits] == [
        (hit.key, hit.score) for hit in before.hits
    ]
