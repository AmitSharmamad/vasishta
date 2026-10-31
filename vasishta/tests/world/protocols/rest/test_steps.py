"""Each REST step on its own: what checks and send refuse, what result hides or decodes."""

import json
from uuid import uuid4

import httpx
import pytest
from pydantic import BaseModel, HttpUrl

from vasishta.config import load
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.postgres.config import PostgresConfig
from vasishta.world.protocols.rest.call import RestCall
from vasishta.world.protocols.rest.checks import Prepared, check
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.protocols.rest.openapi import admit, cut
from vasishta.world.protocols.rest.references import inline, locate
from vasishta.world.protocols.rest.result import read
from vasishta.world.protocols.rest.send import Sent, build
from vasishta.world.security.api.key import Key
from vasishta.world.security.auth import Auth
from vasishta.world.security.webhook.token import Token

REST = RestConfig(url=HttpUrl("https://api.example.test"), version="1", hash="h")
KEY = Key(allowed_hosts=["api.example.test"], place="header", name="X-Key")


def auth(config: BaseModel) -> Auth:
    return Auth.model_validate(
        {"id": uuid4(), "service_id": uuid4(), "kind": "api", "config": config.model_dump()}
    )


def call(**parts: object) -> RestCall:
    return RestCall.model_validate({"service": "vendor", "method": "GET", "endpoint": "/", **parts})


def test_checks_refuse_what_is_not_a_rest_call() -> None:
    with pytest.raises(Refused, match="path starting with"):
        check(call(endpoint="users"), REST, auth(KEY))
    with pytest.raises(Refused, match="not called over REST"):
        check(call(), PostgresConfig(version="1", hash="h"), auth(KEY))
    with pytest.raises(Refused, match="no way to be called"):
        check(call(), REST, auth(Token(header="X")))


def test_send_refuses_a_body_that_does_not_fit_its_type() -> None:
    http = httpx.AsyncClient()
    form = Prepared(method="POST", url="https://api.example.test/", body=["text"])
    form = form.model_copy(
        update={"headers": {"Content-Type": "application/x-www-form-urlencoded"}}
    )
    with pytest.raises(Refused) as refused:
        build(http, form)
    assert refused.value.refusal is Refusal.MALFORMED_CALL
    raw = Prepared(method="POST", url="https://api.example.test/", body={"a": 1})
    raw = raw.model_copy(update={"headers": {"Content-Type": "text/csv"}})
    with pytest.raises(Refused, match="cannot be written as text/csv"):
        build(http, raw)


def sent(status: int, headers: dict[str, str], raw: bytes) -> Sent:
    request = httpx.Request("GET", "https://api.example.test/?token=secret-1")
    response = httpx.Response(status, headers=headers, request=request)
    return Sent(response, raw, "closed", 1)


def test_result_hides_a_secret_the_server_echoes_and_decodes_an_unknown_charset() -> None:
    headers = {"content-type": "text/plain; charset=martian", "x-echo": "secret-1"}
    response = read(sent(200, headers, b"secret-1 said hi"), ["secret-1"], load(), 10_000)
    assert response.url.endswith("token=[secret]")
    assert "x-echo" not in response.headers
    assert response.body == "[secret] said hi"


def test_result_with_no_body_has_none() -> None:
    response = read(sent(204, {}, b""), [], load(), 10_000)
    assert response.status == 204
    assert response.body is None
    assert response.file is None


@pytest.mark.parametrize(
    "text",
    ["{not json", "a: [b", "- just a list", json.dumps({"openapi": "3.1.0", "paths": {"x": {}}})],
)
def test_what_does_not_parse_or_shape_as_a_spec_is_refused(text: str) -> None:
    with pytest.raises(Refused) as refused:
        cut(admit(text))
    assert refused.value.refusal is Refusal.PAYLOAD_INVALID


def test_references_that_leave_the_document_or_point_nowhere_are_refused() -> None:
    root = {"a": {"b": [1, 2]}}
    assert locate(root, "#/a/b/1") == 2
    with pytest.raises(Refused, match="only local"):
        locate(root, "other.json#/a")
    with pytest.raises(Refused, match="unresolvable"):
        locate(root, "#/a/c")
    with pytest.raises(Refused, match="unresolvable"):
        locate(root, "#/a/b/9")


def test_nesting_beyond_reason_is_refused() -> None:
    deep: dict[str, object] = {}
    node = deep
    for _ in range(500):
        inner: dict[str, object] = {}
        node["x"] = inner
        node = inner
    with pytest.raises(Refused, match="nesting"):
        inline(deep, deep)
