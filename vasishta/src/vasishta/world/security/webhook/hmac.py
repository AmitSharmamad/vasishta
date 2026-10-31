"""HMAC-SHA256 under a secret both sides hold, over the body or the timestamp and body."""

import base64
import hashlib
import hmac
from typing import Literal

from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.webhook.signing import Signing, fresh, required


class Hmac(Signing):
    type: Literal["hmac_sha256"] = "hmac_sha256"
    header: str
    format: Literal["value", "pairs"] = "value"
    prefix: str | None = None
    encoding: Literal["hex", "base64"] = "hex"
    signed: Literal["body", "timestamp.body", "tag:timestamp:body"] = "body"
    tag: str = "v0"
    timestamp_header: str | None = None
    tolerance_s: int = 300

    def verify(self, secret: SecretStr, headers: dict[str, str], body: bytes, now: float) -> None:
        """Nothing when the event is the vendor's and fresh; a refusal otherwise."""
        signatures, timestamp = self.carried(headers)
        mac = hmac.new(
            secret.get_secret_value().encode(), self.message(body, timestamp), hashlib.sha256
        )
        expected = (
            base64.b64encode(mac.digest()).decode()
            if self.encoding == "base64"
            else mac.hexdigest()
        )
        if not any(hmac.compare_digest(candidate, expected) for candidate in signatures):
            raise Refused(Refusal.CREDENTIAL_REJECTED, "the signature does not match")
        if timestamp is not None:
            fresh(timestamp, now, self.tolerance_s)

    def carried(self, headers: dict[str, str]) -> tuple[list[str], str | None]:
        """The signatures the header carries, and the timestamp when one rides with them."""
        value = required(headers, self.header)
        timestamp = required(headers, self.timestamp_header) if self.timestamp_header else None
        if self.format == "value":
            stripped = value.removeprefix(self.prefix) if self.prefix else value
            return [stripped], timestamp
        pairs = [part.strip().partition("=") for part in value.split(",")]
        signatures = [found for key, _, found in pairs if key == "v1"]
        stamps = [found for key, _, found in pairs if key == "t"]
        if not signatures:
            raise Refused(Refusal.CREDENTIAL_MISSING, f"no v1 signature in {self.header}")
        return signatures, stamps[0] if stamps else timestamp

    def message(self, body: bytes, timestamp: str | None) -> bytes:
        if self.signed == "body":
            return body
        if timestamp is None:
            raise Refused(Refusal.CREDENTIAL_MISSING, "this scheme signs a timestamp and none came")
        if self.signed == "timestamp.body":
            return f"{timestamp}.".encode() + body
        return f"{self.tag}:{timestamp}:".encode() + body
