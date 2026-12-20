"""Before anything is opened: the service is a SQLite one, and the stored string a whole path."""

from pathlib import Path

from pydantic import BaseModel, SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.sqlite.call import SqliteCall
from vasishta.world.databases.sqlite.config import SqliteConfig
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.auth import Auth


def check(call: SqliteCall, config: BaseModel, auth: Auth) -> SqliteConfig:
    """The service's config and auth are handed in; the row itself is the tool's to fetch."""
    if not isinstance(config, SqliteConfig):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} is not a SQLite database")
    if not isinstance(auth.config, Connection):
        raise Refused(Refusal.MALFORMED_CALL, f"{call.service} has no path to open")
    return config


def located(secret: SecretStr) -> Path:
    """The file the user's string names; the path itself is never said back."""
    path = Path(secret.get_secret_value())
    if not path.is_absolute():
        message = "the stored connection string must be the absolute path of the database file"
        raise Refused(Refusal.CREDENTIAL_REJECTED, message)
    return path
