"""Sign-in through the browser: the app registered, the redirect, the landing, the token renewed."""

import json
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from uuid import UUID

import httpx
import pytest
from pydantic import HttpUrl

from tests.conftest import Connection
from tests.world.fakes import (
    USER,
    Outcomes,
    Receive,
    Scope,
    Scripted,
    Send,
    Transaction,
    body_of,
    graph_over,
    host_for,
    reply,
    signed_in,
)
from vasishta.agent.http.server import application
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.agent.tools.world.rest import rest
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.rest.call import RestCall
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.security.api.oauth import OAuth, challenge
from vasishta.world.security.auth import Auth
from vasishta.world.security.credential import Credential
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.service import Service

SCHEME = OAuth(
    allowed_hosts=["localhost"],
    grant="authorization_code",
    token_url=HttpUrl("http://localhost/token"),
    authorize_url=HttpUrl("http://localhost/authorize"),
    scopes=["repo", "read:user"],
)


@dataclass
class Identity:
    """A vendor's token endpoint and one API path that echoes the token it was shown."""

    challenge: str = ""
    tokens: list[dict[str, str]] = field(default_factory=list)
    shown: list[str | None] = field(default_factory=list)

    async def app(self, scope: Scope, receive: Receive, send: Send) -> None:
        body = await body_of(receive)
        raw = scope["headers"]
        assert isinstance(raw, list)
        headers = {name.decode(): value.decode() for name, value in raw}
        if scope["path"] == "/token":
            form = {k: v[0] for k, v in parse_qs(body.decode()).items()}
            self.tokens.append(form)
            await reply(send, *self.answer(form))
            return
        self.shown.append(headers.get("authorization"))
        await reply(send, 200, b"application/json", b'{"ok": true}')

    def answer(self, form: dict[str, str]) -> tuple[int, bytes, bytes]:
        if (form.get("client_id"), form.get("client_secret")) != ("app-1", "shh"):
            return 401, b"application/json", b'{"error": "bad client"}'
        if form.get("grant_type") == "client_credentials" and form.get("scope") == "repo read:user":
            return 200, b"application/json", b'{"access_token": "tok3", "expires_in": 3600}'
        return self.granted(form)

    def granted(self, form: dict[str, str]) -> tuple[int, bytes, bytes]:
        if form.get("grant_type") == "refresh_token" and form.get("refresh_token") == "ref1":
            return 200, b"application/json", b'{"access_token": "tok2", "expires_in": 3600}'
        good = (
            form.get("code") == "c0de"
            and challenge(form.get("code_verifier", "")) == self.challenge
        )
        if form.get("grant_type") == "authorization_code" and good:
            granted = {"access_token": "tok1", "expires_in": 3600, "refresh_token": "ref1"}
            return 200, b"application/json", json.dumps(granted).encode()
        return 400, b"application/json", b'{"error": "bad grant"}'


@pytest.fixture
def identity() -> Identity:
    return Identity()


@pytest.fixture
def host(identity: Identity, encryption: Encryption, folder: Path) -> Host:
    return host_for(identity.app, encryption, Outcomes(), files=folder)


@pytest.fixture
async def client(host: Host, connection: Connection) -> httpx.AsyncClient:
    connections = Transaction(connection).connections
    kept = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, Scripted(replies=[]), kept)
    app = application(host, connections, graph)
    return await signed_in(app)


@pytest.fixture
async def service_id(connection: Connection) -> UUID:
    config = RestConfig(url=HttpUrl("http://localhost"), version="1", hash="h")
    service = await Service.install(connection, "shop", config, None)
    await Auth.write(connection, service.id, "api", SCHEME)
    return service.id


async def sign_in(client: httpx.AsyncClient, identity: Identity) -> None:
    """The browser's two hops: to the vendor with our state, back with the vendor's code."""
    sent = await client.get("/oauth/shop")
    assert sent.status_code == 302
    where = urlsplit(sent.headers["location"])
    query = {k: v[0] for k, v in parse_qs(where.query).items()}
    assert (where.scheme, where.netloc, where.path) == ("http", "localhost", "/authorize")
    assert (query["client_id"], query["scope"], query["code_challenge_method"]) == (
        "app-1",
        "repo read:user",
        "S256",
    )
    assert query["redirect_uri"].endswith("/oauth/callback")
    identity.challenge = query["code_challenge"]
    landed = await client.get("/oauth/callback", params={"state": query["state"], "code": "c0de"})
    assert (landed.status_code, landed.text) == (200, "Signed in. You can close this window.")


async def test_the_app_the_redirect_the_landing_and_the_token_on_a_call(
    client: httpx.AsyncClient,
    identity: Identity,
    host: Host,
    connection: Connection,
    service_id: UUID,
) -> None:
    before = await client.get("/oauth/shop")
    assert (before.status_code, before.json()["refusal"]) == (404, "auth_missing")
    app = {"client_id": "app-1", "client_secret": "shh"}
    assert (await client.put("/credentials/shop/app", json=app)).json()["client_id"] == "app-1"
    auth = await Auth.for_service(connection, service_id, "api")
    assert "shh" not in auth.config.model_dump_json()
    await sign_in(client, identity)
    assert [t["grant_type"] for t in identity.tokens] == ["authorization_code"]
    kept = await Credential.get(
        connection, auth.id, USER, Refused(Refusal.CREDENTIAL_MISSING, "none")
    )
    assert kept.reveal(host.encryption).get_secret_value() == "tok1"
    assert kept.refresh_token(host.encryption) is not None
    assert kept.config.signin is None
    called = await rest(
        host, connection, USER, RestCall(service="shop", method="GET", endpoint="/me")
    )
    assert (called.status, identity.shown[-1]) == (200, "Bearer tok1")


async def test_an_expired_token_is_renewed_before_the_call(
    client: httpx.AsyncClient,
    identity: Identity,
    host: Host,
    connection: Connection,
    service_id: UUID,
) -> None:
    del service_id
    await client.put("/credentials/shop/app", json={"client_id": "app-1", "client_secret": "shh"})
    await sign_in(client, identity)
    await connection.execute(
        "UPDATE world.credentials SET expires_at = now() - interval '1 minute'"
    )
    called = await rest(
        host, connection, USER, RestCall(service="shop", method="GET", endpoint="/me")
    )
    assert (called.status, identity.shown[-1]) == (200, "Bearer tok2")
    assert [t["grant_type"] for t in identity.tokens] == ["authorization_code", "refresh_token"]


async def test_what_the_landing_and_the_begin_refuse(
    client: httpx.AsyncClient, identity: Identity, connection: Connection, service_id: UUID
) -> None:
    await client.put("/credentials/shop/app", json={"client_id": "app-1", "client_secret": "shh"})
    unknown = await client.get("/oauth/callback", params={"state": "nobody", "code": "c0de"})
    assert (unknown.status_code, unknown.json()["refusal"]) == (404, "credential_missing")
    denied = await client.get("/oauth/callback", params={"error": "access_denied"})
    assert (denied.status_code, denied.json()["refusal"]) == (401, "credential_rejected")
    sent = await client.get("/oauth/shop")
    state = parse_qs(urlsplit(sent.headers["location"]).query)["state"][0]
    identity.challenge = "not-what-was-sent"
    bad = await client.get("/oauth/callback", params={"state": state, "code": "c0de"})
    assert (bad.status_code, bad.json()["refusal"]) == (401, "credential_rejected")
    await Auth.write(
        connection,
        service_id,
        "api",
        SCHEME.model_copy(update={"grant": "client_credentials", "authorize_url": None}),
    )
    assert (await client.get("/oauth/shop")).status_code == 422


async def test_client_credentials_take_their_own_token_on_the_first_call_and_again_when_expired(
    client: httpx.AsyncClient,
    identity: Identity,
    host: Host,
    connection: Connection,
    service_id: UUID,
) -> None:
    alone = SCHEME.model_copy(update={"grant": "client_credentials", "authorize_url": None})
    await Auth.write(connection, service_id, "api", alone)
    await client.put("/credentials/shop/app", json={"client_id": "app-1", "client_secret": "shh"})
    assert (await client.get("/oauth/shop")).status_code == 422
    asked = RestCall(service="shop", method="GET", endpoint="/me")
    called = await rest(host, connection, USER, asked)
    assert (called.status, identity.shown[-1]) == (200, "Bearer tok3")
    await connection.execute(
        "UPDATE world.credentials SET expires_at = now() - interval '1 minute'"
    )
    await rest(host, connection, USER, asked)
    assert [t["grant_type"] for t in identity.tokens] == ["client_credentials"] * 2
