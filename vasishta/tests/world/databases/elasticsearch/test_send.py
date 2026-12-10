"""One request to a real node: what it answers, how it is cut off, and when nothing comes."""

import json
from datetime import UTC, datetime
from typing import Literal
from uuid import uuid4

import httpx
import pytest
from pydantic import JsonValue, SecretStr

from tests.world.databases.elasticsearch.server import (
    BASIC,
    HOSTS,
    Stall,
    index,
    port,
    run,
    stalling,
)
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.elasticsearch.call import ElasticsearchCall
from vasishta.world.databases.elasticsearch.checks import check
from vasishta.world.databases.elasticsearch.config import ElasticsearchConfig
from vasishta.world.databases.elasticsearch.send import Sent, send
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.key import Key
from vasishta.world.security.auth import Auth

__all__ = ["index", "port"]

Method = Literal["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"]
SHORT = Timeouts(connect_s=1, total_s=0.3)
REFRESH = {"refresh": "true"}


def call(
    method: Method, path: str, body: JsonValue = None, query: dict[str, str] | None = None
) -> ElasticsearchCall:
    return ElasticsearchCall(
        service="search", method=method, path=path, body=body, query=query or {}
    )


def answer(sent: Sent) -> JsonValue:
    assert sent.ended == "closed"
    value: JsonValue = json.loads(sent.raw)
    return value


async def test_a_document_put_is_found_by_a_search(port: int, index: str) -> None:
    put = await run(port, call("PUT", f"/{index}/_doc/milk", {"title": "buy milk"}, REFRESH))
    assert put.status == 201
    query: JsonValue = {"query": {"match": {"title": "milk"}}}
    found = answer(await run(port, call("POST", f"/{index}/_search", query)))
    assert isinstance(found, dict)
    hits = found["hits"]
    assert isinstance(hits, dict)
    assert hits["total"] == {"value": 1, "relation": "eq"}


async def test_a_bulk_list_goes_as_lines_and_each_is_carried_out(port: int, index: str) -> None:
    lines: list[JsonValue] = [
        {"index": {"_index": index, "_id": "a"}},
        {"title": "one"},
        {"delete": {"_index": index, "_id": "0"}},
    ]
    bulk = answer(await run(port, call("POST", "/_bulk", lines, REFRESH)))
    assert isinstance(bulk, dict)
    assert bulk["errors"] is False
    counted = answer(await run(port, call("GET", f"/{index}/_count")))
    assert isinstance(counted, dict)
    assert counted["count"] == 3


async def test_an_error_comes_back_as_the_status_and_body_it_had(port: int) -> None:
    sent = await run(port, call("GET", f"/missing_{uuid4().hex}/_search"))
    assert sent.status == 404
    said = answer(sent)
    assert isinstance(said, dict)
    assert said["status"] == 404


async def test_a_wrong_password_is_the_nodes_own_401(port: int) -> None:
    sent = await run(port, call("GET", "/"), secret=SecretStr("elastic:wrong"))
    assert sent.status == 401


async def test_an_api_key_made_on_the_node_signs_in(port: int) -> None:
    made = answer(await run(port, call("POST", "/_security/api_key", {"name": "test"})))
    assert isinstance(made, dict)
    key = Key(allowed_hosts=HOSTS, place="header", name="Authorization", prefix="ApiKey")
    secret = SecretStr(str(made["encoded"]))
    who = answer(await run(port, call("GET", "/_security/_authenticate"), key, secret))
    assert isinstance(who, dict)
    assert who["authentication_type"] == "api_key"


async def test_a_head_answers_with_its_status_and_no_body(port: int, index: str) -> None:
    sent = await run(port, call("HEAD", f"/{index}"))
    assert (sent.status, sent.raw, sent.ended) == (200, b"", "closed")


async def test_an_answer_past_the_cap_is_cut_there_and_says_so(port: int, index: str) -> None:
    config = ElasticsearchConfig(url=f"http://127.0.0.1:{port}", version="8", hash="")
    auth = Auth(id=uuid4(), kind="api", config=Basic(allowed_hosts=HOSTS))
    prepared = check(call("GET", f"/{index}/_search"), config, auth)
    attachment = prepared.scheme.attach(BASIC, prepared.request, datetime.now(UTC))
    async with httpx.AsyncClient() as http:
        sent = await send(http, prepared.request, attachment, prepared.timeouts, 10)
    assert (sent.status, len(sent.raw), sent.ended) == (200, 10, "cap")


async def test_an_answer_held_past_the_deadline_keeps_what_came() -> None:
    async with stalling(Stall()) as stalled:
        sent = await run(stalled, call("GET", "/"), timeouts=SHORT)
    assert (sent.status, sent.raw, sent.ended) == (200, b'{"hits": ', "deadline")


async def test_a_connection_lost_in_the_answer_keeps_what_came() -> None:
    async with stalling(Stall(drops=True)) as stalled:
        sent = await run(stalled, call("GET", "/"), timeouts=SHORT)
    assert (sent.raw, sent.ended) == (b'{"hits": ', "dropped")


async def test_an_answer_that_will_not_decode_is_cut_where_it_failed() -> None:
    head = b"HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-encoding: gzip\r\n"
    async with stalling(Stall(said=b"not gzip at all", drops=True, head=head)) as stalled:
        sent = await run(stalled, call("GET", "/"), timeouts=SHORT)
    assert (sent.raw, sent.ended) == (b"", "dropped")


@pytest.mark.parametrize("stall", [Stall(said=None), Stall(said=None, drops=True)])
async def test_no_answer_at_all_refuses_and_says_it_may_have_run(stall: Stall) -> None:
    async with stalling(stall) as stalled:
        with pytest.raises(Refused) as refused:
            await run(stalled, call("POST", "/tasks/_doc", {"title": "a"}), timeouts=SHORT)
    assert refused.value.refusal is Refusal.UNREACHABLE
    assert "may or may not" in str(refused.value)


async def test_nothing_listening_refuses() -> None:
    async with stalling(Stall(said=None)) as gone:
        pass
    with pytest.raises(Refused) as refused:
        await run(gone, call("GET", "/"), timeouts=SHORT)
    assert refused.value.refusal is Refusal.UNREACHABLE
