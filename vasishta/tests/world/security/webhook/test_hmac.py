"""HMAC verifies each way a vendor can sign, and refuses what is missing, wrong or stale."""

import base64
import hashlib
import hmac

import pytest
from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.webhook.hmac import Hmac

SECRET = SecretStr("whsec_shared")
BODY = b'{"action":"opened"}'
NOW = 1_700_000_000.0


def mac(message: bytes, encoding: str = "hex") -> str:
    digest = hmac.new(b"whsec_shared", message, hashlib.sha256)
    return (
        base64.b64encode(digest.digest()).decode() if encoding == "base64" else digest.hexdigest()
    )


def test_body_with_a_prefix_in_hex() -> None:
    scheme = Hmac(header="X-Signature", prefix="sha256=")
    scheme.verify(SECRET, {"x-signature": f"sha256={mac(BODY)}"}, BODY, NOW)


def test_body_in_base64() -> None:
    scheme = Hmac(header="X-Signature", encoding="base64")
    scheme.verify(SECRET, {"X-Signature": mac(BODY, "base64")}, BODY, NOW)


def test_timestamp_and_body_as_pairs() -> None:
    scheme = Hmac(header="Sig", format="pairs", signed="timestamp.body")
    stamp = str(int(NOW) - 10)
    header = f"t={stamp},v1=deadbeef,v1={mac(f'{stamp}.'.encode() + BODY)}"
    scheme.verify(SECRET, {"Sig": header}, BODY, NOW)


def test_tagged_timestamp_and_body_from_two_headers() -> None:
    scheme = Hmac(header="Sig", prefix="v0=", signed="tag:timestamp:body", timestamp_header="Ts")
    stamp = str(int(NOW))
    headers = {"Sig": f"v0={mac(f'v0:{stamp}:'.encode() + BODY)}", "Ts": stamp}
    scheme.verify(SECRET, headers, BODY, NOW)


def test_a_wrong_signature_is_rejected() -> None:
    with pytest.raises(Refused) as refused:
        Hmac(header="X-Signature").verify(SECRET, {"X-Signature": mac(b"other")}, BODY, NOW)
    assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED


def test_a_missing_header_is_missing() -> None:
    with pytest.raises(Refused) as refused:
        Hmac(header="X-Signature").verify(SECRET, {}, BODY, NOW)
    assert refused.value.refusal is Refusal.CREDENTIAL_MISSING


def test_a_stale_timestamp_is_rejected() -> None:
    scheme = Hmac(header="Sig", format="pairs", signed="timestamp.body", tolerance_s=60)
    stamp = str(int(NOW) - 61)
    header = f"t={stamp},v1={mac(f'{stamp}.'.encode() + BODY)}"
    with pytest.raises(Refused) as refused:
        scheme.verify(SECRET, {"Sig": header}, BODY, NOW)
    assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED


def test_a_signed_timestamp_that_never_came_is_missing() -> None:
    scheme = Hmac(header="Sig", signed="timestamp.body")
    with pytest.raises(Refused) as refused:
        scheme.verify(SECRET, {"Sig": mac(BODY)}, BODY, NOW)
    assert refused.value.refusal is Refusal.CREDENTIAL_MISSING
