"""Signed requests: AWS Signature Version 4 over the method, path, query, headers and body."""

import hashlib
import hmac
from datetime import datetime
from typing import Literal
from urllib.parse import parse_qsl, quote, urlsplit

from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.api.calling import Attachment, Calling, Request

ALGORITHM = "AWS4-HMAC-SHA256"
SAFE = "-_.~"


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sign(key: bytes, message: str) -> bytes:
    return hmac.new(key, message.encode(), hashlib.sha256).digest()


def canonical_query(query: str) -> str:
    pairs = sorted(parse_qsl(query, keep_blank_values=True))
    return "&".join(f"{quote(k, safe=SAFE)}={quote(v, safe=SAFE)}" for k, v in pairs)


def canonical_headers(headers: dict[str, str]) -> tuple[str, str]:
    """The headers in signing form and the list of their names, both sorted by name."""
    lowered = sorted((name.lower(), " ".join(value.split())) for name, value in headers.items())
    return "".join(f"{k}:{v}\n" for k, v in lowered), ";".join(k for k, _ in lowered)


class Signed(Calling):
    type: Literal["signed"] = "signed"
    algorithm: Literal["aws_sigv4"]
    region: str
    service: str

    def attach(self, secret: SecretStr, request: Request, now: datetime) -> Attachment:
        """The secret is access_key_id:secret_access_key; the result dates and signs the call."""
        access, colon, secret_key = secret.get_secret_value().partition(":")
        if not colon:
            raise Refused(Refusal.CREDENTIAL_MISSING, "a signed credential is access_key:secret")
        parts = urlsplit(request.url)
        stamp = now.strftime("%Y%m%dT%H%M%SZ")
        date = stamp[:8]
        headers = {**request.headers, "host": parts.netloc, "x-amz-date": stamp}
        signed_headers, names = canonical_headers(headers)
        canonical = "\n".join(
            (
                request.method,
                quote(parts.path or "/", safe="/~"),
                canonical_query(parts.query),
                signed_headers,
                names,
                digest(request.body),
            )
        )
        scope = f"{date}/{self.region}/{self.service}/aws4_request"
        to_sign = "\n".join((ALGORITHM, stamp, scope, digest(canonical.encode())))
        key = sign(f"AWS4{secret_key}".encode(), date)
        for part in (self.region, self.service, "aws4_request"):
            key = sign(key, part)
        signature = hmac.new(key, to_sign.encode(), hashlib.sha256).hexdigest()
        authorization = (
            f"{ALGORITHM} Credential={access}/{scope}, SignedHeaders={names}, Signature={signature}"
        )
        return Attachment(headers={"X-Amz-Date": stamp, "Authorization": authorization})
