"""The runs' database, made beside the server's own and loaded from its init files. Never dropped."""

from pathlib import Path
from uuid import UUID

import psycopg
from psycopg.rows import DictRow, dict_row
from pydantic import SecretStr

import vasishta.config
from harness.config import EMAIL, USER
from vasishta.agent.http.users import SALT_BYTES, hashed

SOURCE = Path(vasishta.config.__file__).parent
INITS = (SOURCE / "world" / "init.sql", SOURCE / "agent" / "init.sql")
SALT = bytes(SALT_BYTES)
PASSWORD = "a long enough password for the dataset user"


def database_of(dsn: str) -> str:
    return dsn.rsplit("/", 1)[-1].split("?", 1)[0]


async def ensure_database(server_dsn: str, name: str) -> bool:
    """Create the database on the server the DSN names if it is missing; true when it was made."""
    async with await psycopg.AsyncConnection.connect(server_dsn, autocommit=True) as connection:
        cursor = await connection.execute("SELECT 1 FROM pg_database WHERE datname = %s", (name,))
        if await cursor.fetchone() is not None:
            return False
        await connection.execute(psycopg.sql.SQL("CREATE DATABASE {}").format(psycopg.sql.Identifier(name)))
        return True


async def ensure_schemas(dsn: str) -> bool:
    """Load the server's two init files when the world schema is missing; true when loaded."""
    async with await psycopg.AsyncConnection.connect(dsn) as connection:
        cursor = await connection.execute(
            "SELECT 1 FROM information_schema.schemata WHERE schema_name = 'world'"
        )
        if await cursor.fetchone() is not None:
            return False
        for init in INITS:
            await connection.execute(init.read_text())
        await connection.commit()
        return True


async def ensure_user(
    connection: psycopg.AsyncConnection[DictRow], user_id: UUID = USER, email: str = EMAIL, name: str | None = None
) -> None:
    """The user's row; named after its address unless a suite gives its user a name."""
    await connection.execute(
        "INSERT INTO agent.users (id, email, name, salt, hash) VALUES (%s, %s, %s, %s, %s)"
        " ON CONFLICT DO NOTHING",
        (user_id, email, name or email.split("@")[0], SALT, hashed(SecretStr(PASSWORD), SALT)),
    )
    await connection.commit()


async def connect(dsn: str) -> psycopg.AsyncConnection[DictRow]:
    return await psycopg.AsyncConnection.connect(dsn, row_factory=dict_row)
