"""A shared token the vendor sends in a header on every event, compared in constant time."""

import hmac
from typing import Literal

from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.webhook.signing import Signing, required


class Token(Signing):
    type: Literal["token"] = "token"
    header: str

    def verify(self, secret: SecretStr, headers: dict[str, str], body: bytes, now: float) -> None:
        """Nothing when the header carries the token; the body and the clock play no part."""
        if not hmac.compare_digest(required(headers, self.header), secret.get_secret_value()):
            raise Refused(Refusal.CREDENTIAL_REJECTED, "the token does not match")
