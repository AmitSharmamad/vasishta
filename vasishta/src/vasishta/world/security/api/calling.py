"""What every way of calling an API shares: where calls may go, and what a scheme adds to one."""

from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, Field, SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.credential import Secret
from vasishta.world.security.encryption import Encryption

LOOPBACK = frozenset({"localhost", "127.0.0.1", "::1"})


class Calling(BaseModel):
    model_config = {"frozen": True}

    allowed_hosts: list[str]
    allowed_headers: list[str] = Field(default_factory=list)

    def missing(self) -> Refused:
        """What a user with no stored row is short of; a scheme the user signs in to says so."""
        return Refused(Refusal.CREDENTIAL_MISSING, "no credential for this user")

    async def renew(
        self, http: httpx.AsyncClient, encryption: Encryption, refresh: SecretStr | None
    ) -> Secret | None:
        """A fresh secret for one that expired; none for a scheme that cannot renew."""
        return None


class Request(BaseModel):
    """A call as the tool composed it, before the scheme adds its part."""

    model_config = {"frozen": True}

    method: str
    url: str
    headers: dict[str, str] = Field(default_factory=dict)
    body: bytes = b""


class Attachment(BaseModel):
    """What a scheme adds to a request; applied last, so its headers win."""

    model_config = {"frozen": True}

    headers: dict[str, str] = Field(default_factory=dict)
    query: dict[str, str] = Field(default_factory=dict)


def check_url(url: str, allowed_hosts: list[str]) -> None:
    """Only https, or http to this machine, and only to a host the service allows."""
    parts = urlsplit(url)
    host = parts.hostname or ""
    if parts.scheme != "https" and not (parts.scheme == "http" and host in LOOPBACK):
        raise Refused(Refusal.HOST_NOT_ALLOWED, "a credential rides https, or http to this machine")
    if host not in allowed_hosts:
        raise Refused(Refusal.HOST_NOT_ALLOWED, f"{host} is not a host this service allows")
