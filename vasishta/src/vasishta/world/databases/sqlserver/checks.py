"""Before anything is opened: the service is a SQL Server database, and its host is allowed."""

from dataclasses import dataclass, field

from pydantic import BaseModel, SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.sqlserver.call import SqlserverCall
from vasishta.world.databases.sqlserver.config import SqlserverConfig
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.calling import LOOPBACK
from vasishta.world.security.auth import Auth

#: The port SQL Server answers on where the url names none.
PORT = 1433


@dataclass(frozen=True)
class Address:
    """The string as it goes to the driver, made from the config and the sign-in alone."""

    string: SecretStr = field(repr=False)


def check(call: SqlserverCall, config: BaseModel, auth: Auth) -> tuple[SqlserverConfig, Basic]:
    """The service's config and auth are handed in; the row itself is the tool's to fetch."""
    if not isinstance(config, SqlserverConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not a SQL Server database")
    if not isinstance(auth.config, Basic):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no user and password")
    return config, auth.config


def address(config: SqlserverConfig, secret: SecretStr, allowed_hosts: list[str]) -> Address:
    """The config's host, if allowed, signed in as user:password; encrypted off this machine."""
    host = config.url.host or ""
    if host not in allowed_hosts:
        raise Refused(Refusal.HOST_NOT_ALLOWED, f"{host} is not a host this service allows")
    user, colon, password = secret.get_secret_value().partition(":")
    if not colon:
        raise Refused(Refusal.CREDENTIAL_MISSING, "a basic credential is user:password")
    parts = {
        "Server": f"tcp:{host},{config.url.port or PORT}",
        "UID": user,
        "PWD": password,
        "Authentication": "SqlPassword",
        "Encrypt": "no" if host in LOOPBACK else "yes",
    }
    database = (config.url.path or "").removeprefix("/")
    if database:
        parts["Database"] = database
    # Each value in braces with a '}' doubled, so the driver reads it whole whatever it holds.
    whole = ";".join(f"{name}={{{value.replace('}', '}}')}}}" for name, value in parts.items())
    return Address(string=SecretStr(whole))
