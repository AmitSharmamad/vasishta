"""Every scheme survives the table unchanged, and a change of scheme drops the credentials."""

from datetime import UTC, datetime, timedelta
from functools import partial
from uuid import UUID, uuid4

import httpx
import psycopg
import pytest
from psycopg.rows import DictRow
from psycopg.types.json import Jsonb
from pydantic import HttpUrl, SecretStr

from tests.conftest import someone
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.api.key import Key
from vasishta.world.security.api.oauth import OAuth
from vasishta.world.security.api.public import Public
from vasishta.world.security.api.saml import Saml
from vasishta.world.security.api.signed import Signed
from vasishta.world.security.auth import Auth, Kind
from vasishta.world.security.credential import Credential, Secret, SignIn
from vasishta.world.security.encryption import Encryption
from vasishta.world.security.registry import AuthConfig
from vasishta.world.security.webhook.ed25519 import Ed25519
from vasishta.world.security.webhook.handshake import ExpectTest
from vasishta.world.security.webhook.hmac import Hmac
from vasishta.world.security.webhook.signing import User
from vasishta.world.security.webhook.token import Token
from vasishta.world.security.websocket.handshake import Expect, Open, Send
from vasishta.world.security.websocket.handshake import Handshake as SocketHandshake

HOSTS = ["api.example.test"]
URL = HttpUrl("https://id.example.test/token")
SCHEMES: list[tuple[Kind, AuthConfig]] = [
    ("api", Public(allowed_hosts=HOSTS)),
    ("api", Key(allowed_hosts=HOSTS, place="query", name="api_key")),
    ("api", Basic(allowed_hosts=HOSTS, allowed_headers=["X-Trace"])),
    ("api", OAuth(allowed_hosts=HOSTS, grant="client_credentials", token_url=URL, scopes=["a"])),
    (
        "api",
        Saml(
            allowed_hosts=HOSTS,
            token_url=URL,
            issuer="idp",
            certificate="-----BEGIN CERTIFICATE-----",
            audience="aud",
            entity_id="us",
        ),
    ),
    ("api", Signed(allowed_hosts=HOSTS, algorithm="aws_sigv4", region="eu-west-1", service="s3")),
    ("api", Connection(allowed_hosts=["db.example.test"])),
    (
        "webhook",
        Hmac(
            header="X-Sig",
            format="pairs",
            signed="timestamp.body",
            handshake=ExpectTest(match="ping"),
            url_paths=["/url"],
        ),
    ),
    ("webhook", Ed25519(header="X-Sig", timestamp_header="X-Ts", issued_by=User())),
    ("webhook", Token(header="X-Token", type_path="/type")),
    (
        "websocket",
        SocketHandshake(
            direction="dial",
            steps=[
                Open(open="media", url="wss://x.example.test", headers={"A": "b"}),
                Send(send="media", frame={"hello": 1}),
                Expect(expect="media", match={"ok": True}, timeout_s=3),
            ],
        ),
    ),
]


async def service_id(connection: psycopg.AsyncConnection[DictRow], name: str = "vendor") -> UUID:
    config = {"tool": "rest", "url": "https://api.example.test", "version": "1", "hash": "h"}
    cursor = await connection.execute(
        "INSERT INTO world.services (name, config, state) VALUES (%s, %s, 'current') RETURNING id",
        (name, Jsonb(config)),
    )
    row = await cursor.fetchone()
    assert row is not None
    identifier = row["id"]
    assert isinstance(identifier, UUID)
    return identifier


@pytest.mark.parametrize(("kind", "config"), SCHEMES, ids=[c.type for _, c in SCHEMES])
async def test_a_scheme_reads_back_exactly_as_written(
    connection: psycopg.AsyncConnection[DictRow], kind: Kind, config: AuthConfig
) -> None:
    service = await service_id(connection)
    written = await Auth.write(connection, service, kind, config)
    found = await Auth.for_service(connection, service, kind)
    assert found == written
    assert found.config == config
    assert found.type == config.type


async def test_a_change_of_scheme_drops_the_credentials(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption
) -> None:
    service = await service_id(connection)
    key = await Auth.write(
        connection, service, "api", Key(allowed_hosts=HOSTS, place="header", name="A")
    )
    user = await someone(connection)
    await Credential.store(connection, encryption, key.id, user, Secret(value=SecretStr("k")))
    same = await Auth.write(
        connection, service, "api", Key(allowed_hosts=HOSTS, place="query", name="k")
    )
    assert same.id == key.id
    await Credential.get(connection, key.id, user, Refused(Refusal.CREDENTIAL_MISSING, "none"))
    changed = await Auth.write(connection, service, "api", Basic(allowed_hosts=HOSTS))
    assert changed.id == key.id
    with pytest.raises(Refused):
        await Credential.get(connection, key.id, user, Refused(Refusal.CREDENTIAL_MISSING, "none"))


NOW = datetime(2026, 10, 19, 12, 0, tzinfo=UTC)
PAST = NOW - timedelta(minutes=1)


def answer(status: int, body: dict[str, object], request: httpx.Request) -> httpx.Response:
    del request
    return httpx.Response(status, json=body)


def identity(status: int, body: dict[str, object]) -> httpx.AsyncClient:
    """A token endpoint that answers every grant the same way."""
    return httpx.AsyncClient(transport=httpx.MockTransport(partial(answer, status, body)))


def oauth(encryption: Encryption, *, registered: bool) -> OAuth:
    scheme = OAuth(allowed_hosts=HOSTS, grant="authorization_code", token_url=URL)
    return scheme.with_app(encryption, "app-1", SecretStr("shh")) if registered else scheme


async def test_no_row_is_refused_by_what_the_scheme_says_is_short(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption
) -> None:
    service = await service_id(connection)
    http = identity(500, {})
    expected: list[tuple[AuthConfig, Refusal]] = [
        (
            Key(allowed_hosts=HOSTS, place="header", name="A"),
            Refusal.CREDENTIAL_MISSING,
        ),
        (oauth(encryption, registered=False), Refusal.AUTH_MISSING),
        (oauth(encryption, registered=True), Refusal.SIGN_IN_REQUIRED),
    ]
    for scheme, refusal in expected:
        auth = await Auth.write(connection, service, "api", scheme)
        with pytest.raises(Refused) as refused:
            await auth.secret(connection, http, encryption, uuid4(), NOW)
        assert refused.value.refusal is refusal


async def test_a_sign_in_begun_and_not_finished_is_sign_in_required(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption
) -> None:
    service = await service_id(connection)
    auth = await Auth.write(connection, service, "api", oauth(encryption, registered=True))
    user = await someone(connection)
    signin = SignIn(state="s", verifier="v", expires_at=NOW + timedelta(minutes=10))
    await Credential.begin_signin(connection, encryption, auth.id, user, signin)
    with pytest.raises(Refused) as refused:
        await auth.secret(connection, identity(500, {}), encryption, user, NOW)
    assert refused.value.refusal is Refusal.SIGN_IN_REQUIRED


async def test_expired_with_no_way_to_renew_is_expired(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption
) -> None:
    service = await service_id(connection)
    auth = await Auth.write(
        connection, service, "api", Key(allowed_hosts=HOSTS, place="query", name="k")
    )
    user = await someone(connection)
    await Credential.store(
        connection, encryption, auth.id, user, Secret(value=SecretStr("k"), expires_at=PAST)
    )
    with pytest.raises(Refused) as refused:
        await auth.secret(connection, identity(500, {}), encryption, user, NOW)
    assert refused.value.refusal is Refusal.CREDENTIAL_EXPIRED


async def test_an_expired_token_is_renewed_and_the_fresh_one_kept(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption
) -> None:
    service = await service_id(connection)
    auth = await Auth.write(connection, service, "api", oauth(encryption, registered=True))
    user = await someone(connection)
    gone = Secret(value=SecretStr("tok1"), expires_at=PAST, refresh=SecretStr("ref1"))
    await Credential.store(connection, encryption, auth.id, user, gone)
    http = identity(200, {"access_token": "tok2", "expires_in": 3600})
    fresh = await auth.secret(connection, http, encryption, user, NOW)
    assert fresh.get_secret_value() == "tok2"
    kept = await Credential.get(
        connection, auth.id, user, Refused(Refusal.CREDENTIAL_MISSING, "none")
    )
    assert kept.reveal(encryption).get_secret_value() == "tok2"
    assert kept.refresh_token(encryption) is not None


async def test_a_refused_refresh_grant_is_expired(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption
) -> None:
    service = await service_id(connection)
    auth = await Auth.write(connection, service, "api", oauth(encryption, registered=True))
    user = await someone(connection)
    gone = Secret(value=SecretStr("tok1"), expires_at=PAST, refresh=SecretStr("ref1"))
    await Credential.store(connection, encryption, auth.id, user, gone)
    with pytest.raises(Refused) as refused:
        await auth.secret(connection, identity(400, {"error": "bad grant"}), encryption, user, NOW)
    assert refused.value.refusal is Refusal.CREDENTIAL_EXPIRED


async def test_two_services_proven_by_one_row_hold_one_credential(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption
) -> None:
    drive, docs = await service_id(connection, "drive"), await service_id(connection, "docs")
    row = await Auth.write(connection, drive, "api", oauth(encryption, registered=True))
    own = await Auth.write(
        connection, docs, "api", Key(allowed_hosts=HOSTS, place="query", name="k")
    )
    user = await someone(connection)
    await Credential.store(connection, encryption, row.id, user, Secret(value=SecretStr("tok")))
    proven = await Auth.share(connection, docs, "api", drive)
    assert proven.id == row.id
    assert (await Auth.for_service(connection, docs, "api")).id == row.id
    cursor = await connection.execute(
        "SELECT count(*) AS n FROM world.auth WHERE id = %s", (own.id,)
    )
    left = await cursor.fetchone()
    assert left is not None
    assert left["n"] == 0
    http = identity(500, {})
    for service in (drive, docs):
        auth = await Auth.for_service(connection, service, "api")
        assert (
            await auth.secret(connection, http, encryption, user, NOW)
        ).get_secret_value() == "tok"


async def test_a_scheme_change_on_a_row_two_services_use_drops_the_credential_for_both(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption
) -> None:
    drive, docs = await service_id(connection, "drive"), await service_id(connection, "docs")
    row = await Auth.write(connection, drive, "api", oauth(encryption, registered=True))
    await Auth.share(connection, docs, "api", drive)
    user = await someone(connection)
    await Credential.store(connection, encryption, row.id, user, Secret(value=SecretStr("tok")))
    changed = await Auth.write(
        connection, docs, "api", Key(allowed_hosts=HOSTS, place="query", name="k")
    )
    assert changed.id == row.id
    assert (await Auth.for_service(connection, drive, "api")).type == "key"
    with pytest.raises(Refused):
        await Credential.get(connection, row.id, user, Refused(Refusal.CREDENTIAL_MISSING, "none"))


async def test_the_row_goes_with_the_last_service_proven_by_it(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption
) -> None:
    drive, docs = await service_id(connection, "drive"), await service_id(connection, "docs")
    row = await Auth.write(connection, drive, "api", oauth(encryption, registered=True))
    await Auth.share(connection, docs, "api", drive)
    await connection.execute("DELETE FROM world.services WHERE id = %s", (drive,))
    await Auth.sweep(connection)
    assert (await Auth.get(connection, row.id)).id == row.id
    await connection.execute("DELETE FROM world.services WHERE id = %s", (docs,))
    await Auth.sweep(connection)
    cursor = await connection.execute(
        "SELECT count(*) AS n FROM world.auth WHERE id = %s", (row.id,)
    )
    gone = await cursor.fetchone()
    assert gone is not None
    assert gone["n"] == 0
