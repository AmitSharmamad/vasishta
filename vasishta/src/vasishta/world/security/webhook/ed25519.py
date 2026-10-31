"""Ed25519: the vendor signs the timestamp and body; the row's secret is its public key."""

from typing import Literal

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.webhook.signing import Signing, fresh, required


class Ed25519(Signing):
    type: Literal["ed25519"] = "ed25519"
    header: str
    timestamp_header: str
    tolerance_s: int = 300

    def verify(self, secret: SecretStr, headers: dict[str, str], body: bytes, now: float) -> None:
        """Nothing when the signature opens under the vendor's key and is fresh."""
        signature = required(headers, self.header)
        timestamp = required(headers, self.timestamp_header)
        try:
            public_key = Ed25519PublicKey.from_public_bytes(
                bytes.fromhex(secret.get_secret_value())
            )
            public_key.verify(bytes.fromhex(signature), timestamp.encode() + body)
        except (ValueError, InvalidSignature) as error:
            raise Refused(Refusal.CREDENTIAL_REJECTED, "the signature does not match") from error
        fresh(timestamp, now, self.tolerance_s)
