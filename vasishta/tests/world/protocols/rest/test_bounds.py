"""What bounds a call, over a real socket: the deadline, the cap, a dropped body, no redirects."""

import asyncio
import json
from collections.abc import AsyncIterator, Awaitable, Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID

import httpx
import psycopg
import pytest
from psycopg.rows import DictRow
from psycopg.types.json import Jsonb
from pydantic import SecretStr, ValidationError

from tests.conftest import someone
from tests.world.fakes import Outcomes, host_with
from vasishta.agent.tools.world.rest import rest
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.rest.call import RestCall
from vasishta.world.security.credential import Credential, Secret
from vasishta.world.security.encryption import Encryption

Connection = psycopg.AsyncConnection[DictRow]
Writer = asyncio.StreamWriter
Route = Callable[[Writer], Awaitable[None]]
TOTAL_S = 0.3
CAP = 1000


async def head(writer: Writer, status: int, headers: dict[str, str]) -> None:
    lines = [
        f"HTTP/1.1 {status} X",
        *(f"{k}: {v}" for k, v in headers.items()),
        "Connection: close",
    ]
    writer.write(("\r\n".join(lines) + "\r\n\r\n").encode())
    await writer.drain()


async def whole(writer: Writer, status: int, content_type: str, body: bytes) -> None:
    await head(writer, status, {"Content-Type": content_type, "Content-Length": str(len(body))})
    writer.write(body)
    await writer.drain()


async def slow(writer: Writer) -> None:
    await asyncio.sleep(TOTAL_S * 3)
    await whole(writer, 200, "text/plain", b"late")


async def drip(writer: Writer) -> None:
    await head(writer, 200, {"Content-Type": "application/octet-stream", "Content-Length": "60"})
    for _ in range(6):
        writer.write(b"x" * 10)
        await writer.drain()
        await asyncio.sleep(TOTAL_S / 2)


async def drop(writer: Writer) -> None:
    await head(writer, 200, {"Content-Type": "application/octet-stream", "Content-Length": "100"})
    writer.write(b"x" * 10)
    await writer.drain()


async def big(writer: Writer) -> None:
    await whole(writer, 200, "application/octet-stream", b"x" * (CAP * 3))


async def elsewhere(writer: Writer) -> None:
    where = {
        "Location": "http://127.0.0.1/other",
        "Content-Type": "text/plain",
        "Content-Length": "5",
    }
    await head(writer, 302, where)
    writer.write(b"moved")
    await writer.drain()


async def download(writer: Writer) -> None:
    await head(
        writer,
        200,
        {
            "Content-Type": "application/pdf",
            "Content-Disposition": 'attachment; filename="report.pdf"',
            "Content-Length": "8",
        },
    )
    writer.write(b"%PDF-1.4")
    await writer.drain()


async def refuse(writer: Writer) -> None:
    writer.close()


async def echo(writer: Writer, headers: dict[str, str], body: bytes) -> None:
    seen = {"content_type": headers.get("content-type", ""), "body": body.decode(errors="replace")}
    await whole(writer, 200, "application/json", json.dumps(seen).encode())


ROUTES: dict[str, Route] = {
    "/slow": slow,
    "/drip": drip,
    "/drop": drop,
    "/big": big,
    "/elsewhere": elsewhere,
    "/download": download,
    "/refuse": refuse,
}


async def serve(reader: asyncio.StreamReader, writer: Writer) -> None:
    """One request per connection, read by the HTTP/1.1 rules, answered by its path."""
    request = (await reader.readuntil(b"\r\n\r\n")).decode()
    first, *rest_lines = request.split("\r\n")
    target = first.split(" ")[1]
    headers = {k.lower(): v for k, _, v in (line.partition(": ") for line in rest_lines if line)}
    body = await reader.readexactly(int(headers.get("content-length", "0")))
    path = target.partition("?")[0]
    try:
        if path == "/echo":
            await echo(writer, headers, body)
        else:
            await ROUTES[path](writer)
    finally:
        writer.close()


@pytest.fixture
async def port() -> AsyncIterator[int]:
    server = await asyncio.start_server(serve, "127.0.0.1", 0)
    try:
        yield server.sockets[0].getsockname()[1]
    finally:
        server.close()


@pytest.fixture
async def host(encryption: Encryption, folder: Path) -> AsyncIterator[Host]:
    client = httpx.AsyncClient(follow_redirects=False)
    yield host_with(client, encryption, Outcomes(), body_bytes=CAP, files=folder)
    await client.aclose()


@pytest.fixture
async def user(connection: Connection, encryption: Encryption, port: int) -> UUID:
    service = {
        "tool": "rest",
        "url": f"http://127.0.0.1:{port}",
        "version": "1",
        "hash": "h",
        "timeouts": {"connect_s": TOTAL_S, "read_s": TOTAL_S, "total_s": TOTAL_S},
    }
    cursor = await connection.execute(
        "INSERT INTO world.services (name, config, state) VALUES ('vendor', %s, 'current')"
        " RETURNING id",
        (Jsonb(service),),
    )
    row = await cursor.fetchone()
    assert row is not None
    scheme = {"type": "key", "place": "header", "name": "X-Key", "allowed_hosts": ["127.0.0.1"]}
    cursor = await connection.execute(
        "INSERT INTO world.auth (kind, config) VALUES ('api', %s) RETURNING id", (Jsonb(scheme),)
    )
    auth = await cursor.fetchone()
    assert auth is not None
    await connection.execute(
        "INSERT INTO world.service_auth (service_id, kind, auth_id) VALUES (%s, 'api', %s)",
        (row["id"], auth["id"]),
    )
    user_id = await someone(connection)
    secret = Secret(value=SecretStr("k"))
    await Credential.store(connection, encryption, auth["id"], user_id, secret)
    return user_id


def call(endpoint: str, **parts: object) -> RestCall:
    return RestCall.model_validate(
        {"service": "vendor", "method": "GET", "endpoint": endpoint, **parts}
    )


async def test_no_answer_within_the_deadline_is_unreachable(
    host: Host, connection: Connection, user: UUID
) -> None:
    with pytest.raises(Refused) as refused:
        await rest(host, connection, user, call("/slow"))
    assert refused.value.refusal is Refusal.UNREACHABLE


async def test_a_body_that_outlives_the_deadline_is_cut_and_kept(
    host: Host, connection: Connection, user: UUID
) -> None:
    response = await rest(host, connection, user, call("/drip"))
    assert response.ended == "deadline"
    assert response.body is None
    assert response.file is not None
    assert 0 < response.file.bytes < 60


async def test_a_body_past_the_cap_is_cut_at_the_cap(
    host: Host, connection: Connection, user: UUID
) -> None:
    response = await rest(host, connection, user, call("/big"))
    assert response.ended == "cap"
    assert response.file is not None
    assert response.file.bytes == CAP


async def test_a_dropped_body_keeps_what_arrived(
    host: Host, connection: Connection, user: UUID
) -> None:
    response = await rest(host, connection, user, call("/drop"))
    assert response.ended == "dropped"
    assert response.file is not None
    assert response.file.bytes == 10


async def test_a_closed_connection_is_unreachable(
    host: Host, connection: Connection, user: UUID
) -> None:
    with pytest.raises(Refused) as refused:
        await rest(host, connection, user, call("/refuse"))
    assert refused.value.refusal is Refusal.UNREACHABLE


async def test_a_redirect_is_returned_not_followed(
    host: Host, connection: Connection, user: UUID
) -> None:
    response = await rest(host, connection, user, call("/elsewhere"))
    assert response.status == 302
    assert response.headers["location"] == "http://127.0.0.1/other"
    assert response.body == "moved"


async def test_a_download_keeps_the_name_the_server_gave(
    host: Host, connection: Connection, user: UUID
) -> None:
    response = await rest(host, connection, user, call("/download"))
    assert response.file is not None
    assert (response.file.name, response.file.content_type) == ("report.pdf", "application/pdf")
    assert response.file.path.endswith(".pdf")


async def test_multipart_and_raw_text_bodies(
    host: Host, connection: Connection, user: UUID
) -> None:
    parts = {"a": "1", "b": ["x", "y"]}
    multipart = {"Content-Type": "multipart/form-data"}
    sent = await rest(
        host, connection, user, call("/echo", method="POST", body=parts, headers=multipart)
    )
    assert isinstance(sent.body, dict)
    content_type, body = sent.body["content_type"], sent.body["body"]
    assert isinstance(content_type, str)
    assert isinstance(body, str)
    assert content_type.startswith("multipart/form-data; boundary=")
    assert body.count('name="b"') == 2
    with pytest.raises(ValidationError):
        call("/echo", method="POST", body="plain words")


async def test_an_expired_credential_no_scheme_renews_is_refused_before_sending(
    host: Host, connection: Connection, user: UUID, encryption: Encryption
) -> None:
    cursor = await connection.execute("SELECT id FROM world.auth")
    row = await cursor.fetchone()
    assert row is not None
    gone = Secret(value=SecretStr("k"), expires_at=datetime.now(UTC) - timedelta(seconds=1))
    await Credential.store(connection, encryption, row["id"], user, gone)
    with pytest.raises(Refused) as refused:
        await rest(host, connection, user, call("/echo"))
    assert refused.value.refusal is Refusal.CREDENTIAL_EXPIRED
