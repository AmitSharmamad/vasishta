"""The REST pipeline against a local vendor: what goes out, what comes back, what refuses."""

import json
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import parse_qs
from uuid import UUID, uuid4

import psycopg
import pytest
from psycopg.rows import DictRow
from psycopg.types.json import Jsonb
from pydantic import SecretStr

from tests.conftest import someone
from tests.world.fakes import Receive, Scope, Send, body_of, host_for, reply
from vasishta.agent.tools.world.rest import rest
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.rest.call import RestCall
from vasishta.world.security.credential import Credential, Secret
from vasishta.world.security.encryption import Encryption

Connection = psycopg.AsyncConnection[DictRow]

FIXED: dict[str, tuple[int, bytes, bytes]] = {
    "/binary": (200, b"application/octet-stream", bytes(range(256))),
    "/big": (200, b"application/json", json.dumps({"rows": list(range(5000))}).encode()),
}
KEY = {
    "type": "key",
    "place": "header",
    "name": "Authorization",
    "prefix": "token",
    "allowed_hosts": ["localhost"],
    "allowed_headers": ["X-Allowed"],
}
PUBLIC = {"type": "public", "allowed_hosts": ["localhost"]}


@dataclass
class Seen:
    method: str
    path: str
    query: dict[str, list[str]]
    headers: dict[str, str]
    body: bytes


def answer(seen: Seen) -> tuple[int, bytes, bytes]:
    if seen.path in FIXED:
        return FIXED[seen.path]
    if seen.path == "/private" and seen.headers.get("authorization") != "token ghp_abc":
        return 401, b"application/json", b'{"message":"Bad credentials"}'
    echo = {
        "path": seen.path,
        "auth": seen.headers.get("authorization"),
        "body": seen.body.decode(),
    }
    return 200, b"application/json", json.dumps(echo).encode()


@dataclass
class Vendor:
    """A local service that remembers what it received and answers by path."""

    calls: list[Seen] = field(default_factory=list)

    async def app(self, scope: Scope, receive: Receive, send: Send) -> None:
        body = await body_of(receive)
        raw, path, query_string = scope["headers"], scope["raw_path"], scope["query_string"]
        assert isinstance(raw, list)
        assert isinstance(path, bytes)
        assert isinstance(query_string, bytes)
        headers = {k.decode(): v.decode() for k, v in raw}
        query = parse_qs(query_string.decode())
        seen = Seen(str(scope["method"]), path.decode(), query, headers, body)
        self.calls.append(seen)
        status, content_type, payload = answer(seen)
        await reply(send, status, content_type, payload)


@pytest.fixture
def vendor() -> Vendor:
    return Vendor()


@pytest.fixture
def host(vendor: Vendor, encryption: Encryption, folder: Path) -> Host:
    return host_for(vendor.app, encryption, files=folder)


async def installed(connection: Connection, scheme: Mapping[str, object]) -> UUID:
    """A service called over REST at this machine, with the given api scheme; its auth id."""
    service = {"tool": "rest", "url": "http://localhost", "version": "1", "hash": "h"}
    cursor = await connection.execute(
        "INSERT INTO world.services (name, config, state) VALUES ('vendor', %s, 'current')"
        " RETURNING id",
        (Jsonb(service),),
    )
    row = await cursor.fetchone()
    assert row is not None
    cursor = await connection.execute(
        "INSERT INTO world.auth (kind, config) VALUES ('api', %s) RETURNING id",
        (Jsonb(dict(scheme)),),
    )
    auth = await cursor.fetchone()
    assert auth is not None
    await connection.execute(
        "INSERT INTO world.service_auth (service_id, kind, auth_id) VALUES (%s, 'api', %s)",
        (row["id"], auth["id"]),
    )
    identifier = auth["id"]
    assert isinstance(identifier, UUID)
    return identifier


async def with_credential(connection: Connection, encryption: Encryption, value: str) -> UUID:
    auth_id = await installed(connection, KEY)
    user_id = await someone(connection)
    secret = Secret(value=SecretStr(value))
    await Credential.store(connection, encryption, auth_id, user_id, secret)
    return user_id


@pytest.fixture
async def user(connection: Connection, encryption: Encryption) -> UUID:
    return await with_credential(connection, encryption, "ghp_abc")


def call(**parts: object) -> RestCall:
    return RestCall.model_validate({"service": "vendor", "method": "GET", "endpoint": "/", **parts})


async def test_a_get_with_the_credential_attached(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    response = await rest(host, connection, user, call(endpoint="/private"))
    assert response.status == 200
    assert vendor.calls[0].headers["authorization"] == "token ghp_abc"
    assert isinstance(response.body, dict)
    assert response.body["auth"] == "[secret]"
    assert "ghp_abc" not in response.model_dump_json()


async def test_placeholders_are_one_segment_each(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    parts = {"endpoint": "/repos/{owner}", "path_params": {"owner": "a/b?c"}}
    await rest(host, connection, user, call(**parts))
    assert vendor.calls[0].path == "/repos/a%2Fb%3Fc"


async def test_query_and_allowed_headers_go_and_others_do_not(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    headers = {"X-Allowed": "yes", "Host": "evil", "X-Other": "no", "Content-Type": "text/plain"}
    await rest(host, connection, user, call(query_params={"q": ["a", "b"]}, headers=headers))
    seen = vendor.calls[0]
    assert seen.query == {"q": ["a", "b"]}
    assert seen.headers["x-allowed"] == "yes"
    assert "x-other" not in seen.headers
    assert seen.headers["host"] == "localhost"


async def test_a_json_body_and_a_form_body(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    await rest(host, connection, user, call(method="POST", body={"title": "hi"}))
    form = {"Content-Type": "application/x-www-form-urlencoded"}
    await rest(host, connection, user, call(method="POST", body={"a": "1"}, headers=form))
    assert vendor.calls[0].headers["content-type"] == "application/json"
    assert json.loads(vendor.calls[0].body) == {"title": "hi"}
    assert vendor.calls[1].body == b"a=1"


async def test_a_body_on_a_get_is_malformed(host: Host, connection: Connection, user: UUID) -> None:
    with pytest.raises(Refused) as refused:
        await rest(host, connection, user, call(body={"x": 1}))
    assert refused.value.refusal is Refusal.MALFORMED_CALL


async def test_a_rejected_credential_asks_for_sign_in(
    host: Host, connection: Connection, encryption: Encryption
) -> None:
    user_id = await with_credential(connection, encryption, "wrong")
    with pytest.raises(Refused) as refused:
        await rest(host, connection, user_id, call(endpoint="/private"))
    assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED


async def test_no_credential_is_missing(host: Host, connection: Connection) -> None:
    await installed(connection, KEY)
    with pytest.raises(Refused) as refused:
        await rest(host, connection, uuid4(), call())
    assert refused.value.refusal is Refusal.CREDENTIAL_MISSING


async def test_a_public_service_needs_none(
    host: Host, connection: Connection, vendor: Vendor
) -> None:
    await installed(connection, PUBLIC)
    response = await rest(host, connection, uuid4(), call())
    assert response.status == 200
    assert "authorization" not in vendor.calls[0].headers


async def test_binary_and_oversized_bodies_become_files(
    host: Host, connection: Connection, user: UUID
) -> None:
    binary = await rest(host, connection, user, call(endpoint="/binary"))
    big = await rest(host, connection, user, call(endpoint="/big"))
    assert binary.body is None
    assert binary.file is not None
    assert (binary.file.content_type, binary.file.bytes) == ("application/octet-stream", 256)
    assert binary.file.path.startswith("/files/")
    assert (host.config.files / Path(binary.file.path).name).read_bytes() == bytes(range(256))
    assert big.body is None
    assert big.file is not None
    assert big.file.content_type == "application/json"


async def test_an_unknown_service_or_host_refuses(
    host: Host, connection: Connection, encryption: Encryption
) -> None:
    with pytest.raises(Refused) as unknown:
        await rest(host, connection, uuid4(), call())
    assert unknown.value.refusal is Refusal.UNKNOWN_SERVICE
    auth_id = await installed(connection, {**KEY, "allowed_hosts": ["api.example.test"]})
    await Credential.store(connection, encryption, auth_id, None, Secret(value=SecretStr("k")))
    with pytest.raises(Refused) as bound:
        await rest(host, connection, None, call())
    assert bound.value.refusal is Refusal.HOST_NOT_ALLOWED


SIGNED = {
    "type": "signed",
    "algorithm": "aws_sigv4",
    "region": "us-east-1",
    "service": "iam",
    "allowed_hosts": ["localhost"],
}


async def test_a_signed_scheme_signs_the_built_request(
    host: Host, connection: Connection, encryption: Encryption, vendor: Vendor
) -> None:
    auth_id = await installed(connection, SIGNED)
    user_id = await someone(connection)
    keys = Secret(value=SecretStr("AKIDEXAMPLE:wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY"))
    await Credential.store(connection, encryption, auth_id, user_id, keys)
    response = await rest(host, connection, user_id, call(method="POST", body={"a": 1}))
    assert response.status == 200
    seen = vendor.calls[0].headers
    assert seen["x-amz-date"].endswith("Z")
    assert seen["authorization"].startswith("AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/")
    signed_headers = seen["authorization"].split("SignedHeaders=")[1].split(",")[0].split(";")
    assert {"content-type", "host", "x-amz-date"} <= set(signed_headers)
    assert "wJalrXUtnFEMI" not in response.model_dump_json()
