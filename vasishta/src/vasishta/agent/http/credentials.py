"""A credential entered, the vendor's app registered, a sign-in begun, the OAuth landing."""

import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse, RedirectResponse
from pydantic import BaseModel, SecretStr

from vasishta.agent.http.users import Me, who
from vasishta.host import Connections, Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.api.oauth import OAuth
from vasishta.world.security.auth import Auth
from vasishta.world.security.credential import Credential, Secret, SignIn
from vasishta.world.services.service import Service

#: How long the browser has to come back from the vendor.
SIGNIN_MINUTES = 10
LANDING = "/oauth/callback"


class Stored(BaseModel):
    """What the user is told back: never the secret."""

    model_config = {"frozen": True}

    service: str
    expires_at: datetime | None
    updated_at: datetime


class Listed(BaseModel):
    """GET /credentials: one credential by the service's name, its scheme, its expiry."""

    model_config = {"frozen": True}

    service: str
    type: str
    expires_at: datetime | None


def by_service(one: Listed) -> str:
    return one.service


class App(BaseModel):
    """The vendor's app registration the user made: its id and its secret."""

    model_config = {"frozen": True}

    client_id: str
    client_secret: SecretStr


def signing_in(auth: Auth) -> OAuth:
    """The row's scheme when it is one that signs in through the browser."""
    if not isinstance(auth.config, OAuth):
        raise Refused(Refusal.MALFORMED_CALL, f"a {auth.type} credential is entered, not signed in")
    return auth.config


@dataclass(frozen=True)
class Credentials:
    host: Host
    connections: Connections

    def routes(self) -> APIRouter:
        """The user's credentials and a sign-in begun, one line per route; the landing apart."""
        router = APIRouter()
        route = router.add_api_route
        route("/credentials", self.held, methods=["GET"])
        route("/credentials/{service}", self.store, methods=["PUT"])
        route("/credentials/{service}", self.remove, methods=["DELETE"])
        route("/credentials/{service}/app", self.register, methods=["PUT"])
        route("/oauth/{service}", self.begin, methods=["GET"])
        return router

    def landed(self) -> APIRouter:
        """The OAuth landing: the vendor sends the browser back here with no bearer token."""
        router = APIRouter()
        router.add_api_route(LANDING, self.callback, methods=["GET"])
        return router

    @property
    def landing(self) -> str:
        return str(self.host.config.public_url).rstrip("/") + LANDING

    async def held(self, me: Annotated[Me, Depends(who)]) -> list[Listed]:
        """GET /credentials: what the user holds, by service: the scheme and the expiry."""
        async with self.connections() as connection:
            held = await Credential.held(connection, me.id)
            names = {one.id: one.name for one in await Service.installed(connection)}
        listed = [
            Listed(service=names[h.service_id], type=h.type, expires_at=h.expires_at) for h in held
        ]
        return sorted(listed, key=by_service)

    async def remove(self, service: str, me: Annotated[Me, Depends(who)]) -> dict[str, str]:
        """DELETE /credentials/{service}: the user's credential for its api path."""
        async with self.connections() as connection:
            installed = await Service.get(connection, service)
            auth = await Auth.for_service(connection, installed.id, "api")
            none = Refused(Refusal.CREDENTIAL_MISSING, "no credential for this user")
            held = await Credential.get(connection, auth.id, me.id, none)
            await held.remove(connection)
        return {"removed": service}

    async def store(self, service: str, secret: Secret, me: Annotated[Me, Depends(who)]) -> Stored:
        """PUT /credentials/{service}: the secret for its api path, sealed for the user."""
        async with self.connections() as connection:
            installed = await Service.get(connection, service)
            auth = await Auth.for_service(connection, installed.id, "api")
            kept = await Credential.store(connection, self.host.encryption, auth.id, me.id, secret)
        return Stored(service=service, expires_at=kept.expires_at, updated_at=kept.updated_at)

    async def register(self, service: str, app: App) -> dict[str, str]:
        """PUT /credentials/{service}/app: the vendor's app, its secret sealed into the auth row."""
        async with self.connections() as connection:
            installed = await Service.get(connection, service)
            auth = await Auth.for_service(connection, installed.id, "api")
            scheme = signing_in(auth).with_app(
                self.host.encryption, app.client_id, app.client_secret
            )
            await Auth.write(connection, installed.id, "api", scheme)
        return {"service": service, "client_id": app.client_id}

    async def begin(self, service: str, me: Annotated[Me, Depends(who)]) -> RedirectResponse:
        """GET /oauth/{service}: the browser is sent to the vendor to sign in."""
        async with self.connections() as connection:
            installed = await Service.get(connection, service)
            auth = await Auth.for_service(connection, installed.id, "api")
            scheme = signing_in(auth)
            signin = SignIn(
                state=secrets.token_urlsafe(32),
                verifier=secrets.token_urlsafe(32),
                expires_at=datetime.now(UTC) + timedelta(minutes=SIGNIN_MINUTES),
            )
            # Refused before the row is written: a grant with no sign-in page leaves no row behind.
            where = scheme.begin(self.host.encryption, signin.state, signin.verifier, self.landing)
            await Credential.begin_signin(connection, self.host.encryption, auth.id, me.id, signin)
        return RedirectResponse(where, status_code=302)

    async def callback(self, state: str = "", code: str = "", error: str = "") -> PlainTextResponse:
        """GET /oauth/callback: the vendor sent the browser back; the code becomes the token."""
        if error:
            raise Refused(Refusal.CREDENTIAL_REJECTED, f"the vendor refused the sign-in: {error}")
        async with self.connections() as connection:
            now = datetime.fromtimestamp(self.host.now(), UTC)
            pending = await Credential.by_signin(connection, state, now)
            scheme = signing_in(await Auth.get(connection, pending.auth_id))
            signin = pending.config.signin
            assert signin is not None
            secret = await scheme.exchange(
                self.host.http, self.host.encryption, code, signin.verifier, self.landing
            )
            await pending.finish_signin(connection, self.host.encryption, secret)
        return PlainTextResponse("Signed in. You can close this window.")
