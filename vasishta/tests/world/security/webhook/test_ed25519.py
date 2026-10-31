"""Ed25519 verifies with the vendor's public key over the timestamp and body."""

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.webhook.ed25519 import Ed25519

BODY = b'{"type":2}'
NOW = 1_700_000_000.0
STAMP = str(int(NOW))


def keys() -> tuple[Ed25519PrivateKey, SecretStr]:
    private = Ed25519PrivateKey.generate()
    public = private.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
    return private, SecretStr(public.hex())


def test_a_signature_under_the_vendor_key_passes() -> None:
    private, public = keys()
    signature = private.sign(STAMP.encode() + BODY).hex()
    scheme = Ed25519(header="X-Signature-Ed25519", timestamp_header="X-Signature-Timestamp")
    scheme.verify(
        public, {"X-Signature-Ed25519": signature, "X-Signature-Timestamp": STAMP}, BODY, NOW
    )


def test_a_tampered_body_is_rejected() -> None:
    private, public = keys()
    signature = private.sign(STAMP.encode() + BODY).hex()
    scheme = Ed25519(header="S", timestamp_header="T")
    with pytest.raises(Refused) as refused:
        scheme.verify(public, {"S": signature, "T": STAMP}, b'{"type":3}', NOW)
    assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED


def test_a_missing_timestamp_is_missing() -> None:
    private, public = keys()
    signature = private.sign(STAMP.encode() + BODY).hex()
    with pytest.raises(Refused) as refused:
        Ed25519(header="S", timestamp_header="T").verify(public, {"S": signature}, BODY, NOW)
    assert refused.value.refusal is Refusal.CREDENTIAL_MISSING
