"""What every way of proving an event shares: who issues the secret, the handshake, the paths."""

import secrets
from typing import Annotated, Literal

from pydantic import BaseModel, Field, SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.webhook.handshake import Handshake, NoHandshake
from vasishta.world.security.webhook.paths import at, header

DEFAULT_TYPE = "event"
SECRET_BYTES = 32


class Us(BaseModel):
    """We make the signing secret and send it in the create call."""

    model_config = {"frozen": True}

    type: Literal["us"] = "us"

    def made(self) -> SecretStr | None:
        return SecretStr(secrets.token_urlsafe(SECRET_BYTES))

    def read(self, reply: object) -> SecretStr | None:
        return None


class Vendor(BaseModel):
    """The vendor makes the signing secret and returns it in its create reply."""

    model_config = {"frozen": True}

    type: Literal["vendor"] = "vendor"
    reply_path: str

    def made(self) -> SecretStr | None:
        return None

    def read(self, reply: object) -> SecretStr | None:
        found = at(reply, self.reply_path)
        if not isinstance(found, str):
            raise Refused(Refusal.NOT_LIVE, "the reply has no signing secret where the row says")
        return SecretStr(found)


class User(BaseModel):
    """The user pastes the signing secret from the vendor's own pages."""

    model_config = {"frozen": True}

    type: Literal["user"] = "user"

    def made(self) -> SecretStr | None:
        return None

    def read(self, reply: object) -> SecretStr | None:
        return None


IssuedBy = Annotated[Us | Vendor | User, Field(discriminator="type")]


class Signing(BaseModel):
    model_config = {"frozen": True}

    type_header: str | None = None
    type_path: str | None = None
    id_header: str | None = None
    issued_by: IssuedBy = Us()
    handshake: Handshake = NoHandshake()
    url_paths: list[str] = Field(default_factory=list)
    secret_paths: list[str] = Field(default_factory=list)
    reply_id_path: str | None = None

    def event_type(self, headers: dict[str, str], payload: object) -> str:
        """The header wins, then the path into the body, else the one word every event gets."""
        if self.type_header is not None:
            return header(headers, self.type_header) or DEFAULT_TYPE
        if self.type_path is not None:
            found = at(payload, self.type_path)
            return found if isinstance(found, str) else DEFAULT_TYPE
        return DEFAULT_TYPE

    def event_id(self, headers: dict[str, str]) -> str | None:
        return header(headers, self.id_header) if self.id_header is not None else None


def required(headers: dict[str, str], name: str) -> str:
    """The header's value, or the refusal every scheme gives when its header is missing."""
    value = header(headers, name)
    if value is None:
        raise Refused(Refusal.CREDENTIAL_MISSING, f"no {name} header")
    return value.strip()


def fresh(timestamp: str, now: float, tolerance_s: int) -> None:
    """The timestamp is whole seconds and within the tolerance of now."""
    if not timestamp.isdigit():
        raise Refused(Refusal.CREDENTIAL_REJECTED, "the timestamp is not whole seconds")
    if abs(now - int(timestamp)) > tolerance_s:
        raise Refused(Refusal.CREDENTIAL_REJECTED, "the event is too old or too far ahead")
