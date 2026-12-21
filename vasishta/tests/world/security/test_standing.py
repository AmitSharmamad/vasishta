"""Where each service stands for one user: the scheme, the app, the credential held."""

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import psycopg
from psycopg.rows import DictRow
from pydantic import HttpUrl, SecretStr

from tests.conftest import someone
from vasishta.world.databases.postgres.config import PostgresConfig
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.security.api.connection import Connection as ByString
from vasishta.world.security.api.key import Key
from vasishta.world.security.api.oauth import OAuth
from vasishta.world.security.api.public import Public
from vasishta.world.security.auth import Auth, Standing
from vasishta.world.security.credential import Credential, Secret
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.service import Page, Service

Connection = psycopg.AsyncConnection[DictRow]
NOW = datetime(2026, 10, 20, 12, 0, tzinfo=UTC)
KEY = Key(allowed_hosts=[], place="header", name="X-Key")
OAUTH = OAuth(
    allowed_hosts=[],
    grant="authorization_code",
    token_url=HttpUrl("https://id.example.test/token"),
    authorize_url=HttpUrl("https://id.example.test/authorize"),
)


async def installed(connection: Connection, name: str) -> Service:
    config = RestConfig(url=HttpUrl(f"https://{name}.example.test"), version="1", hash="h")
    return await Service.install(connection, name, config, None)


async def keyed(
    connection: Connection, encryption: Encryption, name: str, secret: Secret | None, user: UUID
) -> Service:
    """A service proven by a key, with the user's credential for it when one is given."""
    service = await installed(connection, name)
    auth = await Auth.write(connection, service.id, "api", KEY)
    if secret is not None:
        await Credential.store(connection, encryption, auth.id, user, secret)
    return service


async def by_name(connection: Connection, user: UUID | None) -> dict[str, Standing]:
    page = await Page.read(connection)
    standing = await Standing.read(connection, user, [s.id for s in page.services], NOW)
    return {service.name: standing[service.id] for service in page.services}


async def test_the_scheme_and_the_app_decide_where_a_service_stands(
    connection: Connection, encryption: Encryption
) -> None:
    await installed(connection, "bare")
    public = await installed(connection, "public")
    await Auth.write(connection, public.id, "api", Public(allowed_hosts=[]))
    signin = await installed(connection, "signin")
    await Auth.write(connection, signin.id, "api", OAUTH)
    app = await installed(connection, "app")
    await Auth.write(connection, app.id, "api", OAUTH.with_app(encryption, "id", SecretStr("s")))
    alone = OAUTH.model_copy(update={"grant": "client_credentials"})
    unregistered = await installed(connection, "unregistered")
    await Auth.write(connection, unregistered.id, "api", alone)
    registered = await installed(connection, "registered")
    app_of_its_own = alone.with_app(encryption, "i", SecretStr("s"))
    await Auth.write(connection, registered.id, "api", app_of_its_own)
    standing = await by_name(connection, uuid4())
    assert {name: (s.auth, s.registered, s.credential) for name, s in standing.items()} == {
        "bare": (None, False, "missing"),
        "public": ("public", True, "missing"),
        "signin": ("oauth", False, "missing"),
        "app": ("oauth", True, "missing"),
        "unregistered": ("oauth", False, "missing"),
        "registered": ("oauth", True, "held"),
    }


async def test_the_credential_held_decides_the_rest_and_only_for_its_user(
    connection: Connection, encryption: Encryption
) -> None:
    user = await someone(connection)
    yesterday = NOW - timedelta(days=1)
    await keyed(connection, encryption, "keyed", Secret(value=SecretStr("k")), user)
    await keyed(connection, encryption, "none", None, user)
    stale = Secret(value=SecretStr("k"), expires_at=yesterday)
    stale_service = await keyed(connection, encryption, "stale", stale, user)
    renewable = Secret(value=SecretStr("k"), expires_at=yesterday, refresh=SecretStr("r"))
    await keyed(connection, encryption, "renewable", renewable, user)
    standing = await by_name(connection, user)
    assert {name: s.credential for name, s in standing.items()} == {
        "keyed": "held",
        "none": "missing",
        "stale": "expired",
        "renewable": "held",
    }
    assert standing["stale"].expires_at == yesterday
    other = await by_name(connection, uuid4())
    assert {s.credential for s in other.values()} == {"missing"}
    held = await Credential.held(connection, user)
    assert sorted(
        (h.service_id == stale_service.id, h.type, h.expires_at is None) for h in held
    ) == [
        (False, "key", False),
        (False, "key", True),
        (True, "key", False),
    ]


async def test_a_page_is_cut_by_name_offset_and_limit(connection: Connection) -> None:
    for name in ("alpha", "beta", "gamma", "delta"):
        await installed(connection, name)
    page = await Page.read(connection, "A", 1, 2)
    assert ([s.name for s in page.services], page.total) == (["beta", "delta"], 4)
    assert (await Page.read(connection, "mm")).services[0].name == "gamma"
    assert (await Page.read(connection, "zzz")).total == 0
    past = await Page.read(connection, "", 10)
    assert (len(past.services), past.total) == (0, 4)


async def test_a_database_stands_by_its_connection_string(
    connection: Connection, encryption: Encryption
) -> None:
    config = PostgresConfig(version="17", hash="h")
    service = await Service.install(connection, "orders", config, None)
    auth = await Auth.write(connection, service.id, "api", ByString(allowed_hosts=["localhost"]))
    user = await someone(connection)
    assert (await by_name(connection, user))["orders"].credential == "missing"
    secret = Secret(value=SecretStr("postgresql://localhost/orders"))
    await Credential.store(connection, encryption, auth.id, user, secret)
    stands = (await by_name(connection, user))["orders"]
    assert (stands.auth, stands.registered, stands.credential) == ("connection", True, "held")
