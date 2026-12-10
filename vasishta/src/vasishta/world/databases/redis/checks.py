"""Before anything is opened: the service is a Redis one, and its host is allowed."""

from dataclasses import dataclass, field
from urllib.parse import urlsplit

from pydantic import BaseModel, SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.redis.call import RedisCall
from vasishta.world.databases.redis.config import RedisConfig
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.calling import LOOPBACK
from vasishta.world.security.auth import Auth

#: Where Redis listens when the url names no port.
PORT = 6379


@dataclass(frozen=True)
class Address:
    """Where the service is, who signs in, and how the wire is opened."""

    host: str
    port: int
    username: str | None
    password: SecretStr | None = field(repr=False)
    #: The numbered database the url's path names, 0 where it names none.
    database: int
    encrypted: bool


def check(call: RedisCall, config: BaseModel, auth: Auth) -> tuple[RedisConfig, Basic]:
    """The service's config and auth are handed in; the row itself is the tool's to fetch."""
    if not isinstance(config, RedisConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not a Redis database")
    if not isinstance(auth.config, Basic):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no user and password sign-in")
    return config, auth.config


def address(config: RedisConfig, scheme: Basic, secret: SecretStr) -> Address:
    """Where the url leads, its host allowed; off this machine always encrypted."""
    # Read as check_url reads a URL: the host in small letters, an IPv6 one without brackets.
    parts = urlsplit(str(config.url))
    host = parts.hostname or ""
    if host not in scheme.allowed_hosts:
        raise Refused(Refusal.HOST_NOT_ALLOWED, f"{host} is not a host this service allows")
    try:
        database = int(parts.path.removeprefix("/") or "0")
    except ValueError:
        message = "the url's path is a database number, as '/0'"
        raise Refused(Refusal.MALFORMED_CALL, message) from None
    user, colon, password = secret.get_secret_value().partition(":")
    if not colon:
        raise Refused(Refusal.CREDENTIAL_MISSING, "a basic credential is user:password")
    return Address(
        host=host,
        port=parts.port or PORT,
        # An empty user, as in ':password', is Redis's default user.
        username=user or None,
        password=SecretStr(password) if password else None,
        database=database,
        encrypted=host not in LOOPBACK,
    )
