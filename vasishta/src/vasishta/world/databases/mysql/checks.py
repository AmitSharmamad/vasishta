"""Before anything is opened: the service is a MySQL one, its host allowed, its sign-in whole."""

from dataclasses import dataclass
from urllib.parse import unquote

from pydantic import BaseModel, SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.mysql.call import MysqlCall
from vasishta.world.databases.mysql.config import MysqlConfig
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.auth import Auth

#: MySQL's own port, where the address names none.
PORT = 3306


@dataclass(frozen=True)
class Address:
    """Where the service is, and who signs in to it."""

    host: str
    port: int
    user: str
    password: SecretStr
    database: str | None


def check(call: MysqlCall, config: BaseModel, auth: Auth) -> tuple[MysqlConfig, Basic]:
    """The service's config and auth are handed in; the row itself is the tool's to fetch."""
    if not isinstance(config, MysqlConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not a MySQL database")
    if not isinstance(auth.config, Basic):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no user and password sign-in")
    return config, auth.config


def address(config: MysqlConfig, secret: SecretStr, allowed_hosts: list[str]) -> Address:
    """Where the config says, its host allowed; the sign-in is never said back."""
    host = config.url.host or ""
    if host not in allowed_hosts:
        raise Refused(Refusal.HOST_NOT_ALLOWED, f"{host} is not a host this service allows")
    user, colon, password = secret.get_secret_value().partition(":")
    if not colon:
        raise Refused(Refusal.CREDENTIAL_MISSING, "a basic credential is user:password")
    if not user:
        raise Refused(Refusal.CREDENTIAL_REJECTED, "the sign-in must name its user")
    return Address(
        host=host,
        port=config.url.port or PORT,
        user=user,
        password=SecretStr(password),
        database=unquote((config.url.path or "").removeprefix("/")) or None,
    )
