"""Before anything is opened: the service is a database, its values fit, its string is allowed."""

import json
from dataclasses import dataclass

from psycopg import ProgrammingError, postgres
from psycopg.abc import ConnDict
from psycopg.conninfo import conninfo_to_dict
from psycopg.pq import Conninfo
from pydantic import BaseModel, JsonValue, SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.postgres.call import PostgresCall
from vasishta.world.databases.postgres.config import PostgresConfig
from vasishta.world.security.api.calling import LOOPBACK
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.auth import Auth

#: The modes that never go on unencrypted; every other may.
ENCRYPTED = frozenset({"require", "verify-ca", "verify-full"})
#: What makes the driver read its settings or a password from a file here, or write keys to one.
FILES = frozenset({"service", "passfile", "sslkeylogfile"})
#: What takes no empty value; from the environment they could only make a connection stricter, and
#: the time to connect is the call's own.
STRICTER = frozenset(
    {
        "connect_timeout",
        "max_protocol_version",
        "min_protocol_version",
        "require_auth",
        "sslcertmode",
    }
)
#: What the driver would take from this server's environment where a string leaves it out, each at
#: the driver's own value; and a password file that cannot be, or it reads the one in the home.
DEFAULTS = {
    one.keyword.decode(): (one.compiled or b"").decode()
    for one in Conninfo.get_defaults()
    if one.envvar and one.keyword.decode() not in FILES | STRICTER
} | {"passfile": "/dev/null/none"}
JSONB = postgres.types["jsonb"].oid
#: A value sent with no type: Postgres takes the type from where the value stands.
UNTYPED = 0


@dataclass(frozen=True)
class Prepared:
    """The call with its checks behind it: the statement and its values as they go on the wire."""

    statement: bytes
    values: list[bytes | None]
    types: list[int]
    allowed_hosts: list[str]
    timeouts: Timeouts


def encoded(text: str) -> bytes:
    """The text as bytes; the driver would cut it at a zero character and send what is before."""
    if "\0" in text:
        raise Refused(Refusal.MALFORMED_CALL, "Postgres takes no text with a zero character")
    try:
        return text.encode()
    except UnicodeEncodeError as error:
        raise Refused(Refusal.MALFORMED_CALL, "a text holds half of a character") from error


def written(value: JsonValue) -> str:
    """A value as Postgres reads it: a list as an array, an object as JSON, the rest as is."""
    if isinstance(value, list):
        return "{" + ",".join(quoted(one) for one in value) + "}"
    if isinstance(value, dict | bool):
        return json.dumps(value)
    return str(value)


def quoted(value: JsonValue) -> str:
    """A member of an array: a list is a further dimension, and none is not the word NULL."""
    if value is None:
        return "NULL"
    text = written(value)
    if isinstance(value, list):
        return text
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def check(call: PostgresCall, config: BaseModel, auth: Auth) -> Prepared:
    """The service's config and auth are handed in; the row itself is the tool's to fetch."""
    if not isinstance(config, PostgresConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not a Postgres database")
    if not isinstance(auth.config, Connection):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no connection string")
    return Prepared(
        statement=encoded(call.statement),
        values=[None if one is None else encoded(written(one)) for one in call.params],
        types=[JSONB if isinstance(one, dict) else UNTYPED for one in call.params],
        allowed_hosts=auth.config.allowed_hosts,
        timeouts=config.timeouts,
    )


def parsed(secret: SecretStr) -> ConnDict:
    """The string's parts; the driver's own error is dropped, since it repeats the string."""
    try:
        given = conninfo_to_dict(secret.get_secret_value())
    except ProgrammingError:
        message = "the connection string is not one Postgres can read"
        raise Refused(Refusal.CREDENTIAL_REJECTED, message) from None
    named = sorted(FILES & set(given))
    if named:
        message = f"the connection string may not name a file of this server: {', '.join(named)}"
        raise Refused(Refusal.CREDENTIAL_REJECTED, message)
    return given


def address(secret: SecretStr, allowed_hosts: list[str]) -> ConnDict:
    """Where the string leads and how, whole: every host allowed, encrypted off this machine."""
    given = parsed(secret)
    places = [str(given[name]) for name in ("host", "hostaddr") if name in given]
    hosts = [host for place in places for host in place.split(",")]
    if not hosts or "" in hosts:
        raise Refused(Refusal.CREDENTIAL_REJECTED, "the connection string must name its host")
    for host in hosts:
        if host not in allowed_hosts:
            message = f"{host} is not a host this service allows"
            raise Refused(Refusal.HOST_NOT_ALLOWED, message)
    whole = {**DEFAULTS, **given, "client_encoding": "UTF8"}
    if not LOOPBACK.issuperset(hosts) and whole["sslmode"] not in ENCRYPTED:
        whole["sslmode"] = "require"
    return whole
