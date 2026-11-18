"""The benchmark's database, made beside the server's own and loaded from its init files."""

from pathlib import Path

import psycopg
from psycopg import sql
from psycopg.rows import DictRow
from pydantic import SecretStr

import vasishta.config
from lab.config import EMAIL, ENGINE, USER
from vasishta.agent.http.users import SALT_BYTES, hashed
from vasishta.world.security.auth import Auth
from vasishta.world.security.credential import Credential, Secret
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.service import Service

SOURCE = Path(vasishta.config.__file__).parent
INITS = (SOURCE / "world" / "init.sql", SOURCE / "agent" / "init.sql")
SALT = bytes(SALT_BYTES)
#: Nobody signs in as the benchmark's user; the row only has to be whole.
PASSWORD = "a long enough password for the benchmark user"
MADE = "SELECT 1 FROM pg_database WHERE datname = %s"
LOADED = "SELECT 1 FROM information_schema.schemata WHERE schema_name = 'world'"
ADD = """
    INSERT INTO agent.users (id, email, name, salt, hash) VALUES (%s, %s, %s, %s, %s)
    ON CONFLICT DO NOTHING
"""


async def database(server: str, name: str) -> bool:
    """Create the database on the server the address names if it is missing; true when made."""
    async with await psycopg.AsyncConnection.connect(server, autocommit=True) as connection:
        if await (await connection.execute(MADE, (name,))).fetchone() is not None:
            return False
        await connection.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
        return True


async def schemas(dsn: str) -> bool:
    """Load the server's two init files when the world's schema is missing; true when loaded."""
    async with await psycopg.AsyncConnection.connect(dsn) as connection:
        if await (await connection.execute(LOADED)).fetchone() is not None:
            return False
        for init in INITS:
            await connection.execute(init.read_text())
        await connection.commit()
        return True


async def user(connection: psycopg.AsyncConnection[DictRow]) -> None:
    """The row of the one user every set-up runs for."""
    name = EMAIL.partition("@")[0]
    row = (USER, EMAIL, name, SALT, hashed(SecretStr(PASSWORD), SALT))
    await connection.execute(ADD, row)
    await connection.commit()


async def key(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption, typed: SecretStr
) -> Credential:
    """The engine's key sealed for the one user, as the server's own route stores one."""
    service = await Service.get(connection, ENGINE)
    auth = await Auth.for_service(connection, service.id, "api")
    return await Credential.store(connection, encryption, auth.id, USER, Secret(value=typed))
