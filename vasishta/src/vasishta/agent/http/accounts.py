"""Sign-up, sign-in and sign-out, and the users listed and added: the routes over users.py.

The admin is made at boot, or signs up first, and alone adds the others. No password changes.
"""

import asyncio
import hmac
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Request, Response
from fastapi.requests import HTTPConnection
from psycopg import AsyncConnection
from pydantic import SecretStr

from vasishta.agent.http.seeds import sown
from vasishta.agent.http.users import (
    ADMIN,
    COOKIE,
    SALT_BYTES,
    TOKEN_BYTES,
    Account,
    Login,
    Me,
    Named,
    Setup,
    Token,
    User,
    hashed,
    plain,
    who,
)
from vasishta.host import Connections, Host
from vasishta.world.core.refusals import Refusal, Refused


def admin_only(me: Me) -> None:
    """A route the admin alone may take."""
    if not me.admin:
        raise Refused(Refusal.NOT_ALLOWED, "only the admin does this")


async def made_at_boot(host: Host, connections: Connections) -> None:
    """On a fresh installation, the admin made with ADMIN as its password and its seeds sown.

    The embedder not answering leaves the admin made and unsown.
    """
    async with connections() as connection:
        if await User.made(connection):
            return
        salt = secrets.token_bytes(SALT_BYTES)
        made = await asyncio.to_thread(hashed, SecretStr(ADMIN), salt)
        user = await User.first(connection, plain(host.config.admin_username), ADMIN, salt, made)
    try:
        async with connections() as connection:
            await sown(host, connection, user.id)
    except Refused:
        return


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

    def guarded(self) -> APIRouter:
        """The users listed and one added, the admin's alone; one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/users", self.listed, methods=["GET"])
        route("/users", self.add, methods=["POST"])
        return router

    def now(self) -> datetime:
        return datetime.fromtimestamp(self.host.now(), UTC)

    @property
    def reserved(self) -> str:
        """The admin's username, as the config names it and as a row would keep it."""
        return plain(self.host.config.admin_username)

    async def required(self) -> Setup:
        """GET /setup: true until the admin is made, and the username they sign up with."""
        async with self.connections() as connection:
            return Setup(required=not await User.made(connection), admin=self.reserved)

    async def setup(self, account: Account, request: Request, response: Response) -> Me:
        """POST /setup: the admin, made and signed in; another username, or again, refuses."""
        if account.username != self.reserved:
            raise Refused(Refusal.NOT_ALLOWED, f"the admin signs up first, at {self.reserved}")
        salt = secrets.token_bytes(SALT_BYTES)
        made = await asyncio.to_thread(hashed, account.password, salt)
        async with self.connections() as connection:
            user = await User.first(connection, account.username, account.name, salt, made)
            await sown(self.host, connection, user.id)
            return await self.signed(connection, user, request, response)

    async def login(self, login: Login, request: Request, response: Response) -> Me:
        """POST /login: the username and the password checked, a new token set in the cookie."""
        rejected = Refused(Refusal.CREDENTIAL_REJECTED, "the username or the password is wrong")
        async with self.connections() as connection:
            user = await User.by_username(connection, login.username, rejected)
            given = await asyncio.to_thread(hashed, login.password, user.salt)
            if not hmac.compare_digest(given, user.hash):
                raise rejected
            return await self.signed(connection, user, request, response)

    async def listed(self, me: Annotated[Me, Depends(who)]) -> list[Named]:
        """GET /users: everyone, the admin first; the admin's to read."""
        admin_only(me)
        async with self.connections() as connection:
            return await Named.listed(connection)

    async def add(self, account: Account, me: Annotated[Me, Depends(who)]) -> Named:
        """POST /users: one more user, added by the admin alone; a taken username refuses."""
        admin_only(me)
        salt = secrets.token_bytes(SALT_BYTES)
        made = await asyncio.to_thread(hashed, account.password, salt)
        async with self.connections() as connection:
            user = await User.add(connection, account.username, account.name, salt, made)
            await sown(self.host, connection, user.id)
        return Named(id=user.id, username=user.username, name=user.name, created_at=user.created_at)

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
        admin = user.username == self.reserved
        return Me(
            id=user.id,
            username=user.username,
            name=user.name,
            admin=admin,
            expires_at=kept.expires_at,
        )

    async def whom(self, token: str) -> Me:
        """Who a token is; none, or a lapsed one, refuses."""
        missing = Refused(Refusal.SIGN_IN_REQUIRED, "sign in first")
        async with self.connections() as connection:
            return await Me.read(connection, token, self.now(), self.reserved, missing)

    async def signed_in(
        self, request: HTTPConnection, token: Annotated[str, Cookie(alias=COOKIE)] = ""
    ) -> Me:
        """Who the cookie's token is, on every guarded route; kept on the request for the route."""
        me = await self.whom(token)
        request.state.me = me
        return me

    async def me(self, token: Annotated[str, Cookie(alias=COOKIE)] = "") -> Me:
        """GET /me: who is signed in, whether the admin, and until when."""
        return await self.whom(token)

    async def logout(
        self, response: Response, token: Annotated[str, Cookie(alias=COOKIE)] = ""
    ) -> Me:
        """POST /logout: this token ends now and the cookie is cleared; other sign-ins stay."""
        me = await self.whom(token)
        async with self.connections() as connection:
            await Token.remove(connection, token)
        response.delete_cookie(COOKIE)
        return me
