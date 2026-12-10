"""Before anything is sent: the request as it will go, and every call that is refused."""

import json
from uuid import uuid4

import pytest
from pydantic import BaseModel, JsonValue

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.elasticsearch.call import ElasticsearchCall
from vasishta.world.databases.elasticsearch.checks import Prepared, check
from vasishta.world.databases.elasticsearch.config import ElasticsearchConfig
from vasishta.world.databases.postgres.config import PostgresConfig
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.api.key import Key
from vasishta.world.security.auth import Auth
from vasishta.world.security.registry import AuthConfig

HOSTS = ["search.example.test", "127.0.0.1"]
CONFIG = ElasticsearchConfig(url="https://search.example.test:9243/", version="8", hash="")
BASIC = Basic(allowed_hosts=HOSTS)


def checked(
    path: str = "/tasks/_search",
    body: JsonValue = None,
    config: BaseModel = CONFIG,
    scheme: AuthConfig = BASIC,
) -> Prepared:
    call = ElasticsearchCall(service="search", method="POST", path=path, body=body)
    return check(call, config, Auth(id=uuid4(), kind="api", config=scheme))


def test_a_request_goes_to_the_services_address_with_its_query_and_json_body() -> None:
    call = ElasticsearchCall(
        service="search",
        method="POST",
        path="/tasks/_search",
        query={"q": "milk", "size": "2"},
        body={"query": {"match_all": {}}},
    )
    prepared = check(call, CONFIG, Auth(id=uuid4(), kind="api", config=BASIC))
    request = prepared.request
    assert request.url == "https://search.example.test:9243/tasks/_search?q=milk&size=2"
    assert (request.method, request.headers) == ("POST", {"content-type": "application/json"})
    assert json.loads(request.body) == {"query": {"match_all": {}}}
    assert (prepared.scheme, prepared.timeouts) == (BASIC, CONFIG.timeouts)


def test_a_list_goes_a_line_for_each_item_and_no_body_goes_as_none() -> None:
    lines = checked("/_bulk", [{"index": {"_index": "tasks"}}, {"title": "milk"}]).request
    assert lines.headers == {"content-type": "application/x-ndjson"}
    assert lines.body == b'{"index": {"_index": "tasks"}}\n{"title": "milk"}\n'
    empty = checked("/").request
    assert (empty.headers, empty.body) == ({}, b"")


def test_an_api_key_is_a_scheme_it_signs_in_with() -> None:
    key = Key(allowed_hosts=HOSTS, place="header", name="Authorization", prefix="ApiKey")
    assert checked(scheme=key).scheme == key


@pytest.mark.parametrize(
    ("config", "scheme", "said"),
    [
        (PostgresConfig(version="1", hash=""), BASIC, "is not an Elasticsearch"),
        (CONFIG, Connection(allowed_hosts=HOSTS), "no API key or user"),
    ],
)
def test_another_kind_of_service_or_sign_in_refuses(
    config: BaseModel, scheme: AuthConfig, said: str
) -> None:
    with pytest.raises(Refused) as refused:
        checked(config=config, scheme=scheme)
    assert refused.value.refusal is Refusal.MALFORMED_CALL
    assert said in str(refused.value)


@pytest.mark.parametrize("path", ["tasks/_search", "@elsewhere.test/", ""])
def test_a_path_that_does_not_start_with_a_slash_refuses(path: str) -> None:
    with pytest.raises(Refused) as refused:
        checked(path)
    assert refused.value.refusal is Refusal.MALFORMED_CALL


@pytest.mark.parametrize("path", ["/tasks/_doc/a#b", "/tasks/_doc/a?b", "/tasks/_search?size=1"])
def test_a_path_the_url_would_cut_refuses_and_is_never_rewritten(path: str) -> None:
    with pytest.raises(Refused) as refused:
        checked(path)
    assert refused.value.refusal is Refusal.MALFORMED_CALL
    assert "%23 and %3F" in str(refused.value)
    assert checked("/tasks/_doc/a%23b").request.url.endswith("/tasks/_doc/a%23b")


def test_a_path_a_url_cannot_hold_refuses() -> None:
    with pytest.raises(Refused) as refused:
        checked("/tasks/_doc/a\nb")
    assert refused.value.refusal is Refusal.MALFORMED_CALL


def test_patch_goes_as_written() -> None:
    call = ElasticsearchCall(service="search", method="PATCH", path="/_plugins/x", body=[{}])
    prepared = check(call, CONFIG, Auth(id=uuid4(), kind="api", config=BASIC))
    assert prepared.request.method == "PATCH"


@pytest.mark.parametrize(
    "url", ["https://elsewhere.test:9243", "http://search.example.test:9200", "ftp://127.0.0.1"]
)
def test_another_host_or_plain_http_off_this_machine_refuses(url: str) -> None:
    config = CONFIG.model_copy(update={"url": url})
    with pytest.raises(Refused) as refused:
        checked(config=config)
    assert refused.value.refusal is Refusal.HOST_NOT_ALLOWED
