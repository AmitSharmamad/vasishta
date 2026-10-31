"""Sealing is reversible, never repeats a nonce, and refuses a tampered or foreign secret."""

import base64

import pytest
from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.encryption import Encryption


def test_unseal_returns_what_was_sealed(encryption: Encryption) -> None:
    sealed = encryption.seal("ghp_token")
    assert encryption.unseal(sealed).get_secret_value() == "ghp_token"


def test_the_same_secret_seals_differently_each_time(encryption: Encryption) -> None:
    assert encryption.seal("same") != encryption.seal("same")


def test_a_tampered_secret_is_refused(encryption: Encryption) -> None:
    sealed = bytearray(encryption.seal("ghp_token"))
    sealed[-1] ^= 1
    with pytest.raises(Refused) as refused:
        encryption.unseal(bytes(sealed))
    assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED


def test_another_master_key_cannot_open_it(encryption: Encryption) -> None:
    other = Encryption.of(SecretStr(base64.urlsafe_b64encode(bytes(32)).decode()))
    with pytest.raises(Refused):
        other.unseal(encryption.seal("ghp_token"))
    assert other.key_id != encryption.key_id


def test_a_short_master_key_stops_the_boot() -> None:
    with pytest.raises(ValueError, match="32 bytes"):
        Encryption.of(SecretStr(base64.urlsafe_b64encode(b"short").decode()))
