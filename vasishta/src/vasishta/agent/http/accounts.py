"""Sign-up, sign-in and sign-out, and the users listed and added: the routes over users.py."""

import asyncio
import hmac
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Request, Response
from psycopg import AsyncConnection

from vasishta.agent.http.users import (
    COOKIE,
    SALT_BYTES,
    TOKEN_BYTES,
    Account,
    Me,
    Named,
    Setup,
    Token,
    User,
    hashed,
    who,
)
from vasishta.host import Connections, Host
from vasishta.world.core.refusals import Refusal, Refused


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
        """The users listed and one added, behind sign-in; one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/users", self.listed, methods=["GET"])
        route("/users", self.add, methods=["POST"])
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

    async def listed(self) -> list[Named]:
        """GET /users: everyone, the first made first."""
        async with self.connections() as connection:
            return await Named.listed(connection)

    async def add(self, account: Account, me: Annotated[Me, Depends(who)]) -> Named:
        """POST /users: one more user, added by the first user alone; a taken name refuses."""
        salt = secrets.token_bytes(SALT_BYTES)
        made = await asyncio.to_thread(hashed, account.password, salt)
        async with self.connections() as connection:
            first = await Named.listed(connection)
            if not first or first[0].id != me.id:
                raise Refused(Refusal.NOT_ALLOWED, "only the first user adds users")
            user = await User.add(connection, account.name, salt, made)
        return Named(id=user.id, name=user.name, created_at=user.created_at)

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

    async def whom(self, token: str) -> Me:
        """Who a token is; none, or a lapsed one, refuses."""
        missing = Refused(Refusal.SIGN_IN_REQUIRED, "sign in first")
        async with self.connections() as connection:
            return await Me.read(connection, token, self.now(), missing)

    async def signed_in(
        self, request: Request, token: Annotated[str, Cookie(alias=COOKIE)] = ""
    ) -> Me:
        """Who the cookie's token is, on every guarded route; kept on the request for the route."""
        me = await self.whom(token)
        request.state.me = me
        return me

    async def me(self, token: Annotated[str, Cookie(alias=COOKIE)] = "") -> Me:
        """GET /me: who is signed in, and until when."""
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
