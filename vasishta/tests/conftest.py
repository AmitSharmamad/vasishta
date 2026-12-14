"""One rolled-back connection with the tables loaded, a seal, a folder, and a shop to call."""

import base64
import json
import os
import tempfile
from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass, field
from pathlib import Path
from uuid import UUID, uuid4

import psycopg
import pytest
from psycopg.rows import DictRow, dict_row
from psycopg.types.json import Jsonb
from pydantic import HttpUrl, SecretStr

from tests.world.fakes import ACCOUNT, OTHER, OTHERS, USER, Receive, Scope, Send, body_of, reply
from vasishta.agent.http.users import SALT_BYTES, hashed
from vasishta.config import load
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.security.api.key import Key
from vasishta.world.security.auth import Auth
from vasishta.world.security.credential import Credential, Secret
from vasishta.world.security.encryption import Encryption
from vasishta.world.security.webhook.handshake import ExpectTest
from vasishta.world.security.webhook.hmac import Hmac
from vasishta.world.services.service import Service

Connection = psycopg.AsyncConnection[DictRow]
BY_API = Hmac(
    header="X-Signature",
    prefix="sha256=",
    type_header="X-Event",
    id_header="X-Delivery",
    url_paths=["/config/url"],
    secret_paths=["/config/secret"],
    reply_id_path="/id",
    handshake=ExpectTest(match="ping"),
)

SOURCE = Path(__file__).parents[1] / "src" / "vasishta"
INITS = (SOURCE / "world" / "init.sql", SOURCE / "agent" / "init.sql")
#: Both users under one salt, the hash derived once: scrypt is slow by design.
SALT = bytes(SALT_BYTES)
HASH = hashed(SecretStr(ACCOUNT["password"]), SALT)
USERS = """
    INSERT INTO agent.users (id, username, name, salt, hash)
    VALUES (%s, %s, %s, %s, %s), (%s, %s, %s, %s, %s)
"""
SOMEONE = (
    "INSERT INTO agent.users (username, name, salt, hash) VALUES (%s, %s, %s, %s) RETURNING id"
)


@pytest.fixture
async def connection() -> AsyncIterator[psycopg.AsyncConnection[DictRow]]:
    config = load()
    opened = await psycopg.AsyncConnection.connect(
        config.dsn.get_secret_value(), row_factory=dict_row
    )
    async with opened, opened.transaction(force_rollback=True):
        for init in INITS:
            await opened.execute(init.read_text())
        admin = (USER, ACCOUNT["username"], ACCOUNT["name"], SALT, HASH)
        other = (OTHER, OTHERS["username"], OTHERS["name"], SALT, HASH)
        rows = (*admin, *other)
        await opened.execute(USERS, rows)
        yield opened


async def someone(connection: Connection) -> UUID:
    """One more user's row, so a credential, a timer or a webhook has someone to belong to."""
    cursor = await connection.execute(
        SOMEONE, (f"{uuid4().hex}@example.test", "someone", SALT, HASH)
    )
    row = await cursor.fetchone()
    assert row is not None
    identifier = row["id"]
    assert isinstance(identifier, UUID)
    return identifier


@pytest.fixture
def encryption() -> Encryption:
    return Encryption.of(SecretStr(base64.urlsafe_b64encode(os.urandom(32)).decode()))


@pytest.fixture
async def auth_id(connection: psycopg.AsyncConnection[DictRow]) -> UUID:
    """An installed service with one api auth row, so a credential has something to belong to."""
    service = {"tool": "rest", "url": "https://api.example.test", "version": "1", "hash": "h"}
    cursor = await connection.execute(
        "INSERT INTO world.services (name, config, state) VALUES ('example', %s, 'current')"
        " RETURNING id",
        (Jsonb(service),),
    )
    service_row = await cursor.fetchone()
    assert service_row is not None
    auth = {"type": "key", "place": "header", "name": "X-Api-Key", "allowed_hosts": []}
    cursor = await connection.execute(
        "INSERT INTO world.auth (kind, config) VALUES ('api', %s) RETURNING id", (Jsonb(auth),)
    )
    auth_row = await cursor.fetchone()
    assert auth_row is not None
    await connection.execute(
        "INSERT INTO world.service_auth (service_id, kind, auth_id) VALUES (%s, 'api', %s)",
        (service_row["id"], auth_row["id"]),
    )
    identifier = auth_row["id"]
    assert isinstance(identifier, UUID)
    return identifier


@pytest.fixture
def folder() -> Iterator[Path]:
    """An empty folder of this test's own, gone after it."""
    with tempfile.TemporaryDirectory() as made:
        yield Path(made)


@dataclass
class Shop:
    """A service that answers its create-webhook call with an id and a secret, given the key."""

    seen: list[dict[str, object]] = field(default_factory=list)

    async def app(self, scope: Scope, receive: Receive, send: Send) -> None:
        body = json.loads(await body_of(receive) or b"{}")
        raw = scope["headers"]
        assert isinstance(raw, list)
        headers = {name.decode(): value.decode() for name, value in raw}
        self.seen.append({"path": scope["path"], "method": scope["method"], "body": body})
        if headers.get("authorization") != "token ghp_abc":
            await reply(send, 401, b"application/json", b'{"message": "bad credentials"}')
        elif scope["path"] == "/fail":
            await reply(send, 422, b"application/json", b'{"message": "no"}')
        else:
            answer = {"id": "77", "secret": "whsec_from_vendor"}
            await reply(send, 201, b"application/json", json.dumps(answer).encode())


@pytest.fixture
def shop() -> Shop:
    return Shop()


@pytest.fixture
async def service_id(connection: Connection, encryption: Encryption) -> UUID:
    """The shop installed with one operation, GET /x; its api key held, its webhook scheme named."""
    config = RestConfig(url=HttpUrl("http://localhost"), version="1", hash="h")
    service = await Service.install(connection, "shop", config, None)
    content = {"summary": "Who am I", "description": "The caller.", "api": {"method": "GET"}}
    await connection.execute(
        "INSERT INTO world.documents (service_id, key, searchable, content, hitl)"
        " VALUES (%s, 'GET /x', 'GET /x who am i', %s, false)",
        (service.id, json.dumps(content)),
    )
    key = Key(allowed_hosts=["localhost"], place="header", name="Authorization", prefix="token")
    api = await Auth.write(connection, service.id, "api", key)
    await Credential.store(connection, encryption, api.id, USER, Secret(value=SecretStr("ghp_abc")))
    await Auth.write(connection, service.id, "webhook", BY_API)
    return service.id
