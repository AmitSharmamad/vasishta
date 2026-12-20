"""Before anything is opened: the service is MongoDB's, and its string is allowed."""

from dataclasses import dataclass, field

from pydantic import BaseModel, SecretStr
from pymongo.errors import PyMongoError
from pymongo.uri_parser import parse_uri, split_options

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.mongodb.call import MongodbCall
from vasishta.world.databases.mongodb.config import MongodbConfig
from vasishta.world.security.api.calling import LOOPBACK
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.auth import Auth

#: The scheme whose one host stands for those its DNS record names.
NAMED_BY_DNS = "mongodb+srv"
#: What turns the check of a server's certificate off; tlsInsecure is read as both.
UNCHECKED = ("tlsallowinvalidcertificates", "tlsallowinvalidhostnames")


@dataclass(frozen=True)
class Address:
    """Where the string leads, and how its wire is opened."""

    string: SecretStr = field(repr=False)
    database: str
    #: The hosts an operation may go to; none where DNS names them, which the driver then holds to
    #: the domain the string names.
    hosts: frozenset[str] | None
    #: To the one host and no other, whatever replica set it says it is in.
    direct: bool
    encrypted: bool


def check(call: MongodbCall, config: BaseModel, auth: Auth) -> tuple[MongodbConfig, Connection]:
    """The service's config and auth are handed in; the row itself is the tool's to fetch."""
    if not isinstance(config, MongodbConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not a MongoDB database")
    if not isinstance(auth.config, Connection):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no connection string")
    return config, auth.config


def malformed() -> Refused:
    message = "the connection string is not one MongoDB can read; it starts with 'mongodb://'"
    return Refused(Refusal.CREDENTIAL_REJECTED, message)


def address(secret: SecretStr, allowed_hosts: list[str], database: str | None) -> Address:
    """Where the string leads, every host in it allowed; off this machine always encrypted.

    The driver's own errors are dropped: they may repeat the string.
    """
    scheme, _, rest = secret.get_secret_value().partition("://")
    place, _, given = rest.partition("?")
    try:
        # As the plain scheme, since the driver would ask DNS before the host is checked.
        parsed = parse_uri(f"mongodb://{place}")
        options = split_options(given, warn=True) if given else {}
    except (PyMongoError, ValueError):
        raise malformed() from None
    hosts = frozenset(host for host, _ in parsed["nodelist"])
    for host in sorted(hosts.difference(allowed_hosts)):
        raise Refused(Refusal.HOST_NOT_ALLOWED, f"{host} is not a host this service allows")
    by_dns = scheme == NAMED_BY_DNS
    away = by_dns or not hosts <= LOOPBACK
    if away and any(options.get(name) for name in UNCHECKED):
        message = "the connection string may not turn certificate checks off, but to this machine"
        raise Refused(Refusal.CREDENTIAL_REJECTED, message)
    name = database or parsed["database"]
    if name is None:
        message = "the connection string names no database; give one in database"
        raise Refused(Refusal.MALFORMED_CALL, message)
    return Address(
        string=secret,
        database=name,
        hosts=None if by_dns else hosts,
        direct=len(hosts) == 1 and not by_dns and not options.get("loadbalanced"),
        encrypted=away or bool(options.get("tls")),
    )
