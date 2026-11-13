"""Who signs in: the users' rows, the tokens' rows, and who a guarded request is.

The admin is the user at the email the config reserves; accounts.py is the routes.
"""

import hashlib
from datetime import datetime
from typing import Self
from uuid import UUID

from fastapi.requests import HTTPConnection
from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, SecretStr, field_validator

from vasishta.world.core.refusals import Refusal, Refused

#: The cookie the token rides in; httpOnly, so no script on the page ever reads it.
COOKIE = "vasishta"
#: The shortest password a user may choose.
PASSWORD_LEAST = 12
SALT_BYTES = 16
TOKEN_BYTES = 32
#: scrypt's cost, by the names its paper gives them: the interactive setting.
N, R, P = 2**14, 8, 1

COLUMNS = "id, email, name, salt, hash, created_at"
#: The first user, only while there is none, in one statement so two setups cannot both land.
FIRST = f"""
    INSERT INTO agent.users (email, name, salt, hash)
    SELECT %s, %s, %s, %s WHERE NOT EXISTS (SELECT FROM agent.users)
    RETURNING {COLUMNS}
"""
#: One more user; a taken email lands no row, so the connection stays usable.
ADD = f"""
    INSERT INTO agent.users (email, name, salt, hash) VALUES (%s, %s, %s, %s)
    ON CONFLICT (email) DO NOTHING RETURNING {COLUMNS}
"""
#: Every user, the first made first: the admin, then the users they added.
LISTED = "SELECT id, email, name, created_at FROM agent.users ORDER BY created_at, id"
#: Who a token is, while it has not lapsed.
WHO = """
    SELECT u.id, u.email, u.name, t.expires_at
    FROM agent.tokens t JOIN agent.users u ON u.id = t.user_id
    WHERE t.token = %s AND t.expires_at > %s
"""


def plain(email: str) -> str:
    """An email as a row keeps it: trimmed and lowercase; one with no @ inside is refused."""
    kept = email.strip().lower()
    if "@" not in kept[1:-1]:
        message = "an email is a name, an @, and a host"
        raise ValueError(message)
    return kept


class Login(BaseModel):
    """What a user signs in with."""

    model_config = {"frozen": True, "extra": "forbid"}

    email: str = Field(min_length=3)
    password: SecretStr = Field(min_length=PASSWORD_LEAST)

    @field_validator("email")
    @classmethod
    def kept(cls, email: str) -> str:
        return plain(email)


class Account(Login):
    """What a user is signed up with: their sign-in, and the name to show them by."""

    name: str = Field(min_length=1)


class Setup(BaseModel):
    """GET /setup: whether the admin is still to be made, and the email they sign up with."""

    model_config = {"frozen": True}

    required: bool
    admin: str


class User(BaseModel):
    """One row of agent.users: an email, a name and the password's hash, never the password."""

    model_config = {"frozen": True}

    id: UUID
    email: str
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
        cls, connection: AsyncConnection[Row], email: str, name: str, salt: bytes, key: bytes
    ) -> Self:
        """The first user, the key scrypt derived from the password; refused once one exists."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(FIRST, (email, name, salt, key))
            row = await cursor.fetchone()
        if row is None:
            raise Refused(Refusal.NOT_LIVE, "the admin is made; sign in instead")
        return cls.model_validate(row)

    @classmethod
    async def add[Row](
        cls, connection: AsyncConnection[Row], email: str, name: str, salt: bytes, key: bytes
    ) -> Self:
        """One more user; an email already signed up refuses."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(ADD, (email, name, salt, key))
            row = await cursor.fetchone()
        if row is None:
            raise Refused(Refusal.MALFORMED_CALL, f"{email} is signed up already")
        return cls.model_validate(row)

    @classmethod
    async def by_email[Row](
        cls, connection: AsyncConnection[Row], email: str, missing: Refused
    ) -> Self:
        query = f"SELECT {COLUMNS} FROM agent.users WHERE email = %s"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (email,))
            row = await cursor.fetchone()
        if row is None:
            raise missing
        return cls.model_validate(row)


class Named(BaseModel):
    """One user as the list shows them: the email, the name, when they were made; no hash."""

    model_config = {"frozen": True}

    id: UUID
    email: str
    name: str
    created_at: datetime

    @classmethod
    async def listed[Row](cls, connection: AsyncConnection[Row]) -> list[Self]:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(LISTED)
            return [cls.model_validate(row) for row in await cursor.fetchall()]


class Me(BaseModel):
    """Who is signed in, whether they are the admin, and until when."""

    model_config = {"frozen": True}

    id: UUID
    email: str
    name: str
    admin: bool
    expires_at: datetime

    @classmethod
    async def read[Row](
        cls,
        connection: AsyncConnection[Row],
        token: str,
        now: datetime,
        reserved: str,
        missing: Refused,
    ) -> Self:
        """Who the token is, the admin when at the reserved email; none, or lapsed, refuses."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(WHO, (digest(token), now))
            row = await cursor.fetchone()
        if row is None:
            raise missing
        return cls.model_validate({**row, "admin": row["email"] == reserved})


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


async def who(request: HTTPConnection) -> Me:
    """Who the guard found this request to be; a route that acts for them asks for this."""
    found = request.state.me
    assert isinstance(found, Me)
    return found
