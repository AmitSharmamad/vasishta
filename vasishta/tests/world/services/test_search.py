"""Search scopes by the services named, words rank by meaning, operators by words; fetch reads."""

import json
from collections.abc import Mapping
from pathlib import Path
from uuid import UUID

import psycopg
import pytest
from psycopg.rows import DictRow
from pydantic import ValidationError
from pydantic_core import to_json

from tests.world.fakes import USER, Embedder, host_for
from vasishta.agent.tools.world.fetch import fetch
from vasishta.agent.tools.world.install import install
from vasishta.agent.tools.world.search import search
from vasishta.host import Host
from vasishta.pointers import SHORT, shown
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.install import InstallCall, Spec
from vasishta.world.services.search.call import FetchCall, Found, SearchCall, Standing
from vasishta.world.services.search.query import Query
from vasishta.world.services.search.search import rank

Connection = psycopg.AsyncConnection[DictRow]


async def documents(host: Host, connection: Connection, user_id: UUID, call: SearchCall) -> Found:
    """The search tool's answer for a search of documents, the kind every call here asks for."""
    found = await search(host, connection, user_id, call)
    assert isinstance(found, Found)
    return found


def spec(paths: Mapping[str, object]) -> bytes:
    return json.dumps(
        {
            "openapi": "3.1.0",
            "info": {"version": "1"},
            "servers": [{"url": "https://api.example.test"}],
            "paths": dict(paths),
        }
    ).encode()


SHOP = {
    "/orders": {"get": {"summary": "List the orders of a customer"}},
    "/orders/{id}/refund": {"post": {"summary": "Refund an order to the customer"}},
    "/warehouses": {"get": {"summary": "List warehouses and their stock"}},
}
MAIL = {"/messages": {"post": {"summary": "Send a message to an inbox"}}}
EVERY = len(SHOP) + len(MAIL)


@pytest.fixture
def embedder() -> Embedder:
    return Embedder()


@pytest.fixture
async def host(
    connection: Connection, encryption: Encryption, folder: Path, embedder: Embedder
) -> Host:
    (folder / "shop.json").write_bytes(spec(SHOP))
    (folder / "mail.json").write_bytes(spec(MAIL))
    host = host_for(embedder.app, encryption, files=folder)
    specs = [Spec(name="shop", file="/files/shop.json"), Spec(name="mail", file="/files/mail.json")]
    await install(host, connection, USER, InstallCall(specs=specs, tool="rest"))
    return host


@pytest.mark.parametrize("call", [{"query": ""}, {"query": "x", "k": 0}, {"query": "x", "k": 21}])
def test_a_search_outside_its_bounds_is_malformed(call: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        SearchCall.model_validate(call)


def test_a_fetch_outside_its_bounds_is_malformed() -> None:
    with pytest.raises(ValidationError):
        FetchCall(service="shop", keys=[])
    with pytest.raises(ValidationError):
        FetchCall(service="shop", keys=["k"] * 21)


def test_a_query_is_read_as_text_names_and_whether_it_is_literal() -> None:
    names = {"shop", "mail"}
    assert Query.of("refund an order", names) == Query("refund an order", (), literal=False)
    assert Query.of("Shop refund shop", names) == Query("refund", ("shop",), literal=False)
    assert Query.of("mail shop", names) == Query("", ("mail", "shop"), literal=False)
    assert Query.of('"mail" order', names) == Query('"mail" order', (), literal=True)
    assert Query.of("order -refund", names) == Query("order -refund", (), literal=True)
    assert Query.of("orders OR inbox", names) == Query("orders OR inbox", (), literal=True)
    assert Query.of("cash or credit", names) == Query("cash or credit", (), literal=False)


async def test_words_rank_every_installed_service_by_meaning(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    found = await documents(host, connection, USER, SearchCall(query="refund an order", limit=3))
    assert (found.query, found.services, found.count, found.offset) == (
        "refund an order",
        [],
        3,
        0,
    )
    assert found.total == EVERY
    assert sum(found.facets.values()) == found.total
    assert embedder.seen[-1] == ["refund an order"]
    assert [hit.score for hit in found.hits] == sorted(
        (hit.score for hit in found.hits), reverse=True
    )
    assert found.hits[0].searchable
    assert all(
        found.model_dump(mode="json")["hits"][i]["id"] == shown("document", hit.id)
        for i, hit in enumerate(found.hits)
    )


async def test_a_service_word_scopes_and_is_not_searched_for(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    found = await documents(host, connection, USER, SearchCall(query="shop refund", limit=5))
    assert found.services == ["shop"]
    assert {hit.service for hit in found.hits} == {"shop"}
    assert (found.total, found.facets) == (len(SHOP), {"shop": len(SHOP)})
    assert embedder.seen[-1] == ["refund"]


async def test_several_service_words_scope_to_any_of_them(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    found = await documents(host, connection, USER, SearchCall(query="mail shop message", limit=5))
    assert found.services == ["mail", "shop"]
    assert found.facets == {"mail": len(MAIL), "shop": len(SHOP)}
    assert embedder.seen[-1] == ["message"]


async def test_a_bare_service_name_lists_its_operations_by_key_whatever_its_case(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    embedded = len(embedder.seen)
    found = await documents(host, connection, USER, SearchCall(query="Shop", limit=5))
    assert found.services == ["shop"]
    assert [hit.key for hit in found.hits] == sorted(SHOP_KEYS)
    assert {hit.score for hit in found.hits} == {0.0}
    assert len(embedder.seen) == embedded


SHOP_KEYS = ["GET /orders", "POST /orders/{id}/refund", "GET /warehouses"]


async def test_explicit_services_win_and_other_names_stay_words(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    call = SearchCall(query="mail orders", services=["shop"], limit=5)
    found = await documents(host, connection, USER, call)
    assert found.services == ["shop"]
    assert {hit.service for hit in found.hits} == {"shop"}
    assert embedder.seen[-1] == ["mail orders"]


async def test_a_quoted_service_name_is_a_literal_word_and_not_a_scope(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    embedded = len(embedder.seen)
    found = await documents(host, connection, USER, SearchCall(query='"mail"', limit=5))
    assert (found.services, found.total, found.hits) == ([], 0, [])
    assert len(embedder.seen) == embedded


async def test_a_literal_query_matches_words_and_never_embeds(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    embedded = len(embedder.seen)
    phrase = await documents(host, connection, USER, SearchCall(query='"refund an order"', limit=5))
    assert [hit.key for hit in phrase.hits] == ["POST /orders/{id}/refund"]
    without = await documents(host, connection, USER, SearchCall(query="order -refund", limit=5))
    assert [hit.key for hit in without.hits] == ["GET /orders"]
    either = await documents(
        host, connection, USER, SearchCall(query="warehouses OR inbox", limit=5)
    )
    assert [(hit.service, hit.key) for hit in either.hits] == [
        ("mail", "POST /messages"),
        ("shop", "GET /warehouses"),
    ]
    assert len(embedder.seen) == embedded


async def test_a_literal_query_keeps_to_the_service_word(
    host: Host, connection: Connection
) -> None:
    found = await documents(host, connection, USER, SearchCall(query='shop "order"', limit=5))
    assert found.services == ["shop"]
    assert [hit.key for hit in found.hits] == ["GET /orders", "POST /orders/{id}/refund"]


async def test_an_unknown_service_refuses_when_named_and_is_a_word_when_written(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    with pytest.raises(Refused) as refused:
        await documents(host, connection, USER, SearchCall(query="list", services=["nothing"]))
    assert refused.value.refusal is Refusal.UNKNOWN_SERVICE
    found = await documents(host, connection, USER, SearchCall(query="nothing orders", limit=2))
    assert found.services == []
    assert embedder.seen[-1] == ["nothing orders"]


async def test_a_page_walks_the_ranking(host: Host, connection: Connection) -> None:
    call = SearchCall(query="list", services=["mail", "shop"], limit=2)
    first = await documents(host, connection, USER, call)
    second = await documents(host, connection, USER, call.model_copy(update={"offset": 2}))
    assert list(first.facets) == ["mail", "shop"]
    assert first.total == second.total == EVERY
    assert (first.count, second.offset) == (2, 2)
    assert {hit.key for hit in first.hits}.isdisjoint({hit.key for hit in second.hits})
    assert first.hits[0].score >= second.hits[0].score
    past = await documents(host, connection, USER, call.model_copy(update={"offset": 500}))
    assert (past.count, past.hits, past.total) == (0, [], first.total)


async def test_two_identical_calls_answer_byte_for_byte(host: Host, connection: Connection) -> None:
    call = SearchCall(query="list the orders", limit=5)
    first = await documents(host, connection, USER, call)
    second = await documents(host, connection, USER, call)
    assert to_json(first) == to_json(second)


async def test_a_standing_rides_on_a_hit_and_moves_nothing(
    host: Host, connection: Connection
) -> None:
    call = SearchCall(query="list the orders", services=["shop"], limit=3)
    plain = await rank(host, connection, call)
    assert plain.side == "dense"
    first, last = plain.hits[0], plain.hits[-1]
    assert (first.shown, first.used) == (0, 0)
    standings = {
        (first.service, first.key): Standing(shown=30, used=0),
        (last.service, last.key): Standing(shown=0, used=10),
    }
    counted = await rank(host, connection, call, standings)
    assert [(hit.key, hit.score) for hit in counted.hits] == [
        (hit.key, hit.score) for hit in plain.hits
    ]
    by_key = {hit.key: hit for hit in counted.hits}
    assert (by_key[first.key].shown, by_key[first.key].used) == (30, 0)
    assert (by_key[last.key].shown, by_key[last.key].used) == (0, 10)
    listed = await rank(host, connection, SearchCall(query="shop"), standings)
    assert listed.side == "listing"
    assert {hit.score for hit in listed.hits} == {0.0}
    standing = {(hit.key, hit.shown, hit.used) for hit in listed.hits}
    assert standing >= {(first.key, 30, 0), (last.key, 0, 10)}


async def test_fetch_answers_each_document_as_written_in_the_order_asked(
    host: Host, connection: Connection
) -> None:
    keys = ["GET /warehouses", "GET /orders"]
    contents = await fetch(host, connection, USER, FetchCall(service="shop", keys=keys))
    paths = [
        c["api"]["path"] for c in contents if isinstance(c, dict) and isinstance(c["api"], dict)
    ]
    assert paths == ["/warehouses", "/orders"]
    first = contents[0]
    assert isinstance(first, dict)
    assert first["summary"] == "List warehouses and their stock"
    assert isinstance(first["api"], dict)
    assert first["api"]["method"] == "GET"
    assert str(first["document"]).startswith("document#")
    assert len(str(first["document"])) == len("document#") + SHORT


async def test_fetch_names_every_key_the_service_lacks(host: Host, connection: Connection) -> None:
    call = FetchCall(service="shop", keys=["GET /orders", "GET /nothing", "PUT /nothing"])
    with pytest.raises(Refused) as refused:
        await fetch(host, connection, USER, call)
    assert refused.value.refusal is Refusal.MALFORMED_CALL
    assert refused.value.message == "shop has no GET /nothing, PUT /nothing"


async def test_a_service_with_no_documents_to_read_refuses(
    host: Host, connection: Connection
) -> None:
    await connection.execute(
        "INSERT INTO world.services (name, config, state)"
        ' VALUES (\'site\', \'{"tool": "postgres", "version": "1", "hash": "h"}\', \'current\')'
    )
    with pytest.raises(Refused) as refused:
        await fetch(host, connection, USER, FetchCall(service="site", keys=["/"]))
    assert refused.value.refusal is Refusal.MALFORMED_CALL
