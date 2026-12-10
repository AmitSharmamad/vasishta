"""Before anything is sent: each value bound with its type, the host allowed, the key a token."""

import json
from datetime import UTC, datetime
from uuid import UUID

import pytest
from pydantic import SecretStr

from tests.world.databases.snowflake.server import AUTH, CONFIG, HOST, KEY, URL, prepared
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.snowflake.call import SnowflakeCall
from vasishta.world.databases.snowflake.checks import check
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.auth import Auth

CALL = SnowflakeCall(service="acme", statement="SELECT 1")


def test_each_value_is_bound_with_its_type_and_the_statement_goes_as_written() -> None:
    statement = "SELECT ? , ?, ?, ?, ? -- as it is"
    made = prepared(statement, [True, 7, 0.5, "x", None])
    body = json.loads(made.request.body)
    assert body == {
        "statement": statement,
        "timeout": 300,
        "bindings": {
            "1": {"type": "BOOLEAN", "value": "true"},
            "2": {"type": "FIXED", "value": "7"},
            "3": {"type": "REAL", "value": "0.5"},
            "4": {"type": "TEXT", "value": "x"},
            "5": {"type": "TEXT", "value": None},
        },
    }
    assert (made.request.method, made.request.url) == (
        "POST",
        f"{URL}/api/v2/statements?async=true",
    )
    headers = made.request.headers
    assert headers["X-Snowflake-Authorization-Token-Type"] == "PROGRAMMATIC_ACCESS_TOKEN"
    assert "Authorization" not in headers


def test_a_statement_with_no_values_sends_no_bindings() -> None:
    assert json.loads(prepared().request.body) == {"statement": "SELECT 1", "timeout": 300}


def test_the_token_goes_as_a_bearer_header() -> None:
    made = prepared()
    now = datetime.now(UTC)
    attached = made.key.attach(SecretStr("a-token"), made.request, now)
    assert attached.headers == {"Authorization": "Bearer a-token"}


def test_an_address_the_service_does_not_allow_refuses() -> None:
    elsewhere = CONFIG.model_copy(update={"url": "https://other.snowflakecomputing.com"})
    with pytest.raises(Refused) as refused:
        check(CALL, elsewhere, AUTH)
    assert refused.value.refusal is Refusal.HOST_NOT_ALLOWED
    plain = CONFIG.model_copy(update={"url": f"http://{HOST}"})
    with pytest.raises(Refused) as refused:
        check(CALL, plain, AUTH)
    assert refused.value.refusal is Refusal.HOST_NOT_ALLOWED


def test_a_credential_that_is_not_a_token_refuses() -> None:
    string = Auth(id=UUID(int=0), kind="api", config=Connection(allowed_hosts=[HOST]))
    with pytest.raises(Refused) as refused:
        check(CALL, CONFIG, string)
    assert refused.value.refusal is Refusal.MALFORMED_CALL


def test_a_service_that_is_not_snowflake_refuses() -> None:
    with pytest.raises(Refused) as refused:
        check(CALL, Timeouts(), AUTH)
    assert refused.value.refusal is Refusal.MALFORMED_CALL
    assert KEY.allowed_hosts == [HOST]
