"""A shared token in a header, compared in constant time."""

import pytest
from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.webhook.token import Token

SECRET = SecretStr("tok_shared")


def test_the_right_token_passes() -> None:
    Token(header="X-Token").verify(SECRET, {"x-token": "tok_shared"}, b"", 0)


def test_the_wrong_token_is_rejected() -> None:
    with pytest.raises(Refused) as refused:
        Token(header="X-Token").verify(SECRET, {"X-Token": "tok_other"}, b"", 0)
    assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED


def test_no_token_is_missing() -> None:
    with pytest.raises(Refused) as refused:
        Token(header="X-Token").verify(SECRET, {}, b"", 0)
    assert refused.value.refusal is Refusal.CREDENTIAL_MISSING
