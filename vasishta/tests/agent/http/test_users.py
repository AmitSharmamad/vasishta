"""Sign-in over HTTP: the admin made once, a password checked, every other route guarded."""

import dataclasses
import time
from datetime import timedelta

import httpx
import pytest
from fastapi import FastAPI

from tests.conftest import Connection
from tests.world.fakes import (
    ACCOUNT,
    OTHERS,
    Embedder,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    login,
    signed_in,
)
from vasishta.agent.http.accounts import made_at_boot
from vasishta.agent.http.server import application
from vasishta.agent.http.users import COOKIE
from vasishta.config import Config
from vasishta.host import Host
from vasishta.world.security.encryption import Encryption

#: A day past how long a token lasts.
LAPSE = timedelta(days=Config.model_fields["token_days"].default + 1)
THIRD = {"username": "third@example.test", "name": "third", "password": ACCOUNT["password"]}


def past_the_lapse() -> float:
    return time.time() + LAPSE.total_seconds()


@pytest.fixture
def host(encryption: Encryption) -> Host:
    return host_for(Embedder().app, encryption)  # a sign-up embeds the seeds


@pytest.fixture
async def nobody(connection: Connection) -> None:
    """The users' table empty, as a deployment is before its admin."""
    await connection.execute("DELETE FROM agent.users")


def app_on(host: Host, connection: Connection) -> FastAPI:
    connections = Transaction(connection).connections
    return application(host, connections, graph_over(host, connections, Scripted(replies=[]), []))


def bare(app: FastAPI, token: str = "") -> httpx.AsyncClient:
    """A client of the app holding the given token in the cookie, or no cookie at all."""
    held = {COOKIE: token} if token else {}
    transport = httpx.ASGITransport(app=app)
    return httpx.AsyncClient(transport=transport, base_url="http://agent", cookies=held)


@pytest.mark.usefixtures("nobody")
async def test_the_admin_is_made_once_at_the_reserved_username_and_signed_in_by_a_cookie(
    host: Host, connection: Connection
) -> None:
    app = app_on(host, connection)
    client = bare(app)
    assert (await client.get("/setup")).json() == {"required": True, "admin": ACCOUNT["username"]}
    other = await client.post("/setup", json=OTHERS)
    assert (other.status_code, other.json()["refusal"]) == (403, "not_allowed")
    made = await client.post("/setup", json=ACCOUNT)
    assert made.status_code == 200
    assert (made.json()["name"], made.json()["admin"]) == ("user", True)
    cookie = made.headers["set-cookie"]
    assert cookie.startswith(f"{COOKIE}=")
    assert "HttpOnly" in cookie
    assert "samesite=lax" in cookie.lower()
    assert made.cookies[COOKIE] not in made.text
    assert "password" not in made.text
    assert (await client.get("/setup")).json()["required"] is False
    again = await bare(app).post("/setup", json={**ACCOUNT, "name": "other"})
    assert (again.status_code, again.json()["refusal"]) == (409, "not_live")
    me = await bare(app, made.cookies[COOKIE]).get("/me")
    assert (me.json()["name"], me.json()["admin"]) == ("user", True)
    short = await bare(app).post("/setup", json={"username": "x@y.z", "name": "x", "password": "y"})
    assert short.status_code == 422


@pytest.mark.usefixtures("nobody")
async def test_a_fresh_installation_boots_with_the_admin_signed_in_as_admin_and_admin(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption, admin_username="admin")
    connections = Transaction(connection).connections
    await made_at_boot(host, connections)
    await made_at_boot(host, connections)
    cursor = await connection.execute("SELECT username, name FROM agent.users")
    assert await cursor.fetchall() == [{"username": "admin", "name": "admin"}]
    app = app_on(host, connection)
    assert (await bare(app).get("/setup")).json()["required"] is False
    signed = await bare(app).post("/login", json={"username": "admin", "password": "admin"})
    assert (signed.status_code, signed.json()["admin"]) == (200, True)
    wrong = await bare(app).post("/login", json={"username": "admin", "password": "nimda"})
    assert wrong.status_code == 401


async def test_a_password_is_checked_and_a_wrong_one_refused(
    host: Host, connection: Connection
) -> None:
    app = app_on(host, connection)
    await signed_in(app)
    right = await bare(app).post("/login", json=login(ACCOUNT))
    assert right.status_code == 200
    assert (await bare(app, right.cookies[COOKIE]).get("/me")).is_success
    wrongs = (
        {**login(ACCOUNT), "password": "not the password"},
        {**login(ACCOUNT), "username": "nobody@example.test"},
    )
    for wrong in wrongs:
        refused = await bare(app).post("/login", json=wrong)
        assert (refused.status_code, refused.json()["refusal"]) == (401, "credential_rejected")
        assert "set-cookie" not in refused.headers
    rows = await connection.execute("SELECT hash FROM agent.users")
    assert ACCOUNT["password"].encode() not in (await rows.fetchone() or {}).get("hash", b"")


async def test_every_route_but_sign_in_the_landing_and_the_inbound_is_guarded(
    host: Host, connection: Connection
) -> None:
    app = app_on(host, connection)
    await signed_in(app)
    for method, path in (("GET", "/memories"), ("GET", "/services"), ("POST", "/chats")):
        refused = await bare(app).request(method, path)
        assert (refused.status_code, refused.json()["refusal"]) == (401, "sign_in_required")
    assert (await bare(app, "not-a-token").get("/memories")).status_code == 401
    assert (await bare(app).get("/me")).status_code == 401
    landing = await bare(app).get("/oauth/callback", params={"state": "s", "code": "c"})
    assert landing.json().get("refusal") != "sign_in_required"
    inbound = await bare(app).post("/webhooks/unknown", content=b"{}")
    assert inbound.status_code != 401


async def test_signing_out_ends_that_token_and_a_lapsed_one_refuses(
    host: Host, connection: Connection
) -> None:
    app = app_on(host, connection)
    first = await signed_in(app)
    ended = first.cookies[COOKIE]
    second = (await bare(app).post("/login", json=login(ACCOUNT))).cookies[COOKIE]
    out = await first.post("/logout")
    assert out.json()["name"] == "user"
    assert "max-age=0" in out.headers["set-cookie"].lower()
    assert (await bare(app, ended).get("/me")).status_code == 401
    assert (await bare(app, second).get("/memories")).is_success
    lapsed = bare(app_on(dataclasses.replace(host, now=past_the_lapse), connection), second)
    refused = await lapsed.get("/memories")
    assert (refused.status_code, refused.json()["refusal"]) == (401, "sign_in_required")


async def test_the_admin_adds_the_users_and_nobody_else_lists_or_adds(
    host: Host, connection: Connection
) -> None:
    app = app_on(host, connection)
    admin = await signed_in(app)
    other = await signed_in(app, OTHERS)
    listed = (await admin.get("/users")).json()
    assert [row["username"] for row in listed] == [ACCOUNT["username"], OTHERS["username"]]
    assert all("hash" not in row and "salt" not in row for row in listed)
    added = await admin.post("/users", json=THIRD)
    assert (added.status_code, added.json()["username"]) == (200, THIRD["username"])
    signed = await bare(app).post("/login", json=login(THIRD))
    assert (signed.status_code, signed.json()["admin"]) == (200, False)
    taken = await admin.post("/users", json={**THIRD, "name": "again"})
    assert (taken.status_code, taken.json()["refusal"]) == (422, "malformed_call")
    cased = await admin.post("/users", json={**THIRD, "username": " Third@Example.test "})
    assert cased.status_code == 422
    refused = await other.post("/users", json={**THIRD, "username": "fourth@example.test"})
    assert (refused.status_code, refused.json()["refusal"]) == (403, "not_allowed")
    assert (await other.get("/users")).status_code == 403
    assert (await bare(app).get("/users")).status_code == 401
