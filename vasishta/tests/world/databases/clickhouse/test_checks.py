"""A call goes only to its service's address, where the service allows, with its values."""

import pytest

from tests.world.databases.clickhouse.server import AUTH
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.clickhouse.call import ClickhouseCall
from vasishta.world.databases.clickhouse.checks import check
from vasishta.world.databases.clickhouse.config import ClickhouseConfig
from vasishta.world.databases.postgres.config import PostgresConfig
from vasishta.world.security.api.key import Key
from vasishta.world.security.auth import Auth

CONFIG = ClickhouseConfig(url="http://localhost:8123", version="25.8", hash="")
CALL = ClickhouseCall(service="s", statement="SELECT 1")


def test_the_statement_goes_to_the_services_address() -> None:
    request = check(CALL, CONFIG, AUTH).request
    assert (request.method, request.url, request.body) == (
        "POST",
        "http://localhost:8123/",
        b"SELECT 1",
    )


def test_a_host_not_allowed_or_plain_http_off_this_machine_refuses() -> None:
    wrong = [
        ("https://evil.test:8443", "evil.test is not a host this service allows"),
        ("http://db.example.test:8123", "a credential rides https, or http to this machine"),
    ]
    for url, message in wrong:
        config = ClickhouseConfig(url=url, version="25.8", hash="")
        with pytest.raises(Refused) as refused:
            check(CALL, config, AUTH)
        assert refused.value.refusal is Refusal.HOST_NOT_ALLOWED
        assert refused.value.message == message


def test_values_go_as_clickhouse_reads_them_from_text() -> None:
    call = ClickhouseCall(
        service="s",
        statement="SELECT {a:Int8}",
        params={"a": 1, "b": 0.5, "c": True, "d": None, "e": "x\\y\tz\n"},
    )
    assert check(call, CONFIG, AUTH).values == {
        "a": "1",
        "b": "0.5",
        "c": "true",
        "d": "\\N",
        "e": "x\\\\y\\tz\\n",
    }


def test_another_database_or_credential_refuses() -> None:
    key = Auth(id=AUTH.id, kind="api", config=Key(allowed_hosts=[], name="k", place="header"))
    wrong = [
        (PostgresConfig(version="1", hash=""), AUTH, "s is not a ClickHouse database"),
        (CONFIG, key, "s has no user to sign in with"),
    ]
    for config, auth, message in wrong:
        with pytest.raises(Refused) as refused:
            check(CALL, config, auth)
        assert (refused.value.refusal, refused.value.message) == (Refusal.MALFORMED_CALL, message)
