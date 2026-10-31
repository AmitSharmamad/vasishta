"""The edges of security: no auth row, a handshake with nothing to answer, bad pairs."""

from uuid import uuid4

import psycopg
import pytest
from psycopg.rows import DictRow
from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.auth import Auth
from vasishta.world.security.webhook.handshake import Echo
from vasishta.world.security.webhook.hmac import Hmac
from vasishta.world.security.webhook.signing import fresh


async def test_a_service_with_no_row_for_the_path_refuses(
    connection: psycopg.AsyncConnection[DictRow],
) -> None:
    with pytest.raises(Refused) as refused:
        await Auth.for_service(connection, uuid4(), "webhook")
    assert refused.value.refusal is Refusal.AUTH_MISSING


def test_an_echo_without_its_challenge_is_refused() -> None:
    echo = Echo(match="verify", challenge_path="/challenge", reply_field="c")
    with pytest.raises(Refused, match="no challenge"):
        echo.answer("verify", {"type": "verify"})


def test_pairs_without_a_signature_are_missing() -> None:
    scheme = Hmac(header="Sig", format="pairs", signed="timestamp.body")
    with pytest.raises(Refused) as refused:
        scheme.verify(SecretStr("s"), {"Sig": "t=1700000000"}, b"", 1_700_000_000)
    assert refused.value.refusal is Refusal.CREDENTIAL_MISSING


def test_a_timestamp_that_is_not_whole_seconds_is_rejected() -> None:
    with pytest.raises(Refused) as refused:
        fresh("17000000.5", 1_700_000_000, 300)
    assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED


def test_a_row_that_proves_events_does_not_call_an_api() -> None:
    row = Auth(id=uuid4(), kind="webhook", config=Hmac(header="X-Sig"))
    with pytest.raises(Refused) as refused:
        row.calling()
    assert refused.value.refusal is Refusal.MALFORMED_CALL
