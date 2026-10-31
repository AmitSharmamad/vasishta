"""Sign-in: the first user made once, a password checked, the token kept in a cookie we set.

One user's rows for now: every row the agent writes is USER's, whoever signs in.
"""

import asyncio
import hashlib
import hmac
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated, Self
from uuid import UUID

from fastapi import APIRouter, Cookie, Request, Response
from psycopg import AsyncConnection
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, SecretStr

from vasishta.host import Connections, Host
from vasishta.world.core.refusals import Refusal, Refused

USER = UUID(int=0)
#: The cookie the token rides in; httpOnly, so no script on the page ever reads it.
COOKIE = "vasishta"
#: The shortest password the first user may choose.
PASSWORD_LEAST = 12
SALT_BYTES = 16
TOKEN_BYTES = 32
#: scrypt's cost, by the names its paper gives them: the interactive setting.
N, R, P = 2**14, 8, 1

#: The first user, only while there is none, in one statement so two setups cannot both land.
FIRST = """
    INSERT INTO agent.users (name, salt, hash)
    SELECT %s, %s, %s WHERE NOT EXISTS (SELECT FROM agent.users)
    RETURNING id, name, salt, hash, created_at
"""
#: Who a token is, while it has not lapsed.
WHO = """
    SELECT u.id, u.name, t.expires_at
    FROM agent.tokens t JOIN agent.users u ON u.id = t.user_id
    WHERE t.token = %s AND t.expires_at > %s
"""


class Account(BaseModel):
    """What the user signs up and signs in with."""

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
    async def named[Row](
        cls, connection: AsyncConnection[Row], name: str, missing: Refused
    ) -> Self:
        query = "SELECT id, name, salt, hash, created_at FROM agent.users WHERE name = %s"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (name,))
            row = await cursor.fetchone()
        if row is None:
            raise missing
        return cls.model_validate(row)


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


@dataclass(frozen=True)
class Users:
    host: Host
    connections: Connections

    def routes(self) -> APIRouter:
        """Sign-up, sign-in and sign-out, one line per route; /me and /logout read the cookie."""
        router = APIRouter()
        route = router.add_api_route
        route("/setup", self.required, methods=["GET"])
        route("/setup", self.setup, methods=["POST"])
        route("/login", self.login, methods=["POST"])
        route("/logout", self.logout, methods=["POST"])
        route("/me", self.me, methods=["GET"])
        return router

    def now(self) -> datetime:
        return datetime.fromtimestamp(self.host.now(), UTC)

    async def required(self) -> Setup:
        """GET /setup: true until the first user is made."""
        async with self.connections() as connection:
            return Setup(required=not await User.made(connection))

    async def setup(self, account: Account, request: Request, response: Response) -> Me:
        """POST /setup: the first user, made and signed in; refused once one exists."""
        salt = secrets.token_bytes(SALT_BYTES)
        made = await asyncio.to_thread(hashed, account.password, salt)
        async with self.connections() as connection:
            user = await User.first(connection, account.name, salt, made)
            return await self.signed(connection, user, request, response)

    async def login(self, account: Account, request: Request, response: Response) -> Me:
        """POST /login: the name and the password checked, a new token set in the cookie."""
        rejected = Refused(Refusal.CREDENTIAL_REJECTED, "the name or the password is wrong")
        async with self.connections() as connection:
            user = await User.named(connection, account.name, rejected)
            given = await asyncio.to_thread(hashed, account.password, user.salt)
            if not hmac.compare_digest(given, user.hash):
                raise rejected
            return await self.signed(connection, user, request, response)

    async def signed[Row](
        self, connection: AsyncConnection[Row], user: User, request: Request, response: Response
    ) -> Me:
        """A new token, kept as its hash and set in the cookie; Secure when the request is https."""
        token = secrets.token_urlsafe(TOKEN_BYTES)
        lasts = timedelta(days=self.host.config.token_days)
        kept = await Token.write(connection, token, user.id, self.now() + lasts)
        response.set_cookie(
            COOKIE,
            token,
            max_age=int(lasts.total_seconds()),
            httponly=True,
            samesite="lax",
            secure=request.url.scheme == "https",
        )
        return Me(id=user.id, name=user.name, expires_at=kept.expires_at)

    async def signed_in(self, token: Annotated[str, Cookie(alias=COOKIE)] = "") -> Me:
        """Who the cookie's token is, on every guarded route; none, or a lapsed one, refuses."""
        missing = Refused(Refusal.SIGN_IN_REQUIRED, "sign in first")
        async with self.connections() as connection:
            return await Me.read(connection, token, self.now(), missing)

    async def me(self, token: Annotated[str, Cookie(alias=COOKIE)] = "") -> Me:
        """GET /me: who is signed in, and until when."""
        return await self.signed_in(token)

    async def logout(
        self, response: Response, token: Annotated[str, Cookie(alias=COOKIE)] = ""
    ) -> Me:
        """POST /logout: this token ends now and the cookie is cleared; other sign-ins stay."""
        me = await self.signed_in(token)
        async with self.connections() as connection:
            await Token.remove(connection, token)
        response.delete_cookie(COOKIE)
        return me
