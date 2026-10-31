"""Who signs in: the users' rows, the tokens' rows, and who a guarded request is.

The first user adds the others; accounts.py is the routes.
"""

import hashlib
from datetime import datetime
from typing import Self
from uuid import UUID

from fastapi import Request
from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, SecretStr

from vasishta.world.core.refusals import Refusal, Refused

#: The cookie the token rides in; httpOnly, so no script on the page ever reads it.
COOKIE = "vasishta"
#: The shortest password a user may choose.
PASSWORD_LEAST = 12
SALT_BYTES = 16
TOKEN_BYTES = 32
#: scrypt's cost, by the names its paper gives them: the interactive setting.
N, R, P = 2**14, 8, 1

COLUMNS = "id, name, salt, hash, created_at"
#: The first user, only while there is none, in one statement so two setups cannot both land.
FIRST = f"""
    INSERT INTO agent.users (name, salt, hash)
    SELECT %s, %s, %s WHERE NOT EXISTS (SELECT FROM agent.users)
    RETURNING {COLUMNS}
"""
#: One more user; a taken name lands no row, so the connection stays usable.
ADD = f"""
    INSERT INTO agent.users (name, salt, hash) VALUES (%s, %s, %s)
    ON CONFLICT (name) DO NOTHING RETURNING {COLUMNS}
"""
#: Every user, the first made first: the first is the one who set the deployment up.
LISTED = "SELECT id, name, created_at FROM agent.users ORDER BY created_at, id"
#: Who a token is, while it has not lapsed.
WHO = """
    SELECT u.id, u.name, t.expires_at
    FROM agent.tokens t JOIN agent.users u ON u.id = t.user_id
    WHERE t.token = %s AND t.expires_at > %s
"""


class Account(BaseModel):
    """What a user signs up and signs in with."""

    model_config = {"frozen": True, "extra": "forbid"}

    name: str = Field(min_length=1)
    password: SecretStr = Field(min_length=PASSWORD_LEAST)


class Setup(BaseModel):
    """GET /setup: whether the first user is still to be made."""

    model_config = {"frozen": True}

    required: bool


class User(BaseModel):
    """One row of agent.users: a name and the password's hash, never the password."""

    model_config = {"frozen": True}

    id: UUID
    name: str
    salt: bytes
    hash: bytes
    created_at: datetime

    @classmethod
    async def made[Row](cls, connection: AsyncConnection[Row]) -> bool:
        """Whether the first user is made."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute("SELECT EXISTS (SELECT FROM agent.users) AS made")
            row = await cursor.fetchone()
        assert row is not None
        return bool(row["made"])

    @classmethod
    async def first[Row](
        cls, connection: AsyncConnection[Row], name: str, salt: bytes, key: bytes
    ) -> Self:
        """The first user, the key scrypt derived from the password; refused once one exists."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(FIRST, (name, salt, key))
            row = await cursor.fetchone()
        if row is None:
            raise Refused(Refusal.NOT_LIVE, "the first user is made; sign in instead")
        return cls.model_validate(row)

    @classmethod
    async def add[Row](
        cls, connection: AsyncConnection[Row], name: str, salt: bytes, key: bytes
    ) -> Self:
        """One more user; a name already taken refuses."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(ADD, (name, salt, key))
            row = await cursor.fetchone()
        if row is None:
            raise Refused(Refusal.MALFORMED_CALL, f"a user is named {name} already")
        return cls.model_validate(row)

    @classmethod
    async def named[Row](
        cls, connection: AsyncConnection[Row], name: str, missing: Refused
    ) -> Self:
        query = f"SELECT {COLUMNS} FROM agent.users WHERE name = %s"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (name,))
            row = await cursor.fetchone()
        if row is None:
            raise missing
        return cls.model_validate(row)


class Named(BaseModel):
    """One user as the list shows them: the name and when they were made, never the hash."""

    model_config = {"frozen": True}

    id: UUID
    name: str
    created_at: datetime

    @classmethod
    async def listed[Row](cls, connection: AsyncConnection[Row]) -> list[Self]:
        """Every user, the first made first."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(LISTED)
            return [cls.model_validate(row) for row in await cursor.fetchall()]


class Me(BaseModel):
    """Who is signed in, and until when."""

    model_config = {"frozen": True}

    id: UUID
    name: str
    expires_at: datetime

    @classmethod
    async def read[Row](
        cls, connection: AsyncConnection[Row], token: str, now: datetime, missing: Refused
    ) -> Self:
        """Who the token is; none, or a lapsed one, refuses."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(WHO, (digest(token), now))
            row = await cursor.fetchone()
        if row is None:
            raise missing
        return cls.model_validate(row)


class Token(BaseModel):
    """One row of agent.tokens: a sign-in, kept as the token's SHA-256, never the token."""

    model_config = {"frozen": True}

    token: bytes
    user_id: UUID
    expires_at: datetime

    @classmethod
    async def write[Row](
        cls, connection: AsyncConnection[Row], token: str, user_id: UUID, expires_at: datetime
    ) -> Self:
        query = "INSERT INTO agent.tokens (token, user_id, expires_at) VALUES (%s, %s, %s)"
        kept = cls(token=digest(token), user_id=user_id, expires_at=expires_at)
        await connection.execute(query, (kept.token, user_id, expires_at))
        return kept

    @classmethod
    async def remove[Row](cls, connection: AsyncConnection[Row], token: str) -> None:
        await connection.execute("DELETE FROM agent.tokens WHERE token = %s", (digest(token),))


def hashed(password: SecretStr, salt: bytes) -> bytes:
    return hashlib.scrypt(password.get_secret_value().encode(), salt=salt, n=N, r=R, p=P)


def digest(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


async def who(request: Request) -> Me:
    """Who the guard found this request to be; a route that acts for them asks for this."""
    found = request.state.me
    assert isinstance(found, Me)
    return found
