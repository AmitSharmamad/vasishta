"""The gRPC pipeline against a local vendor: what goes out, what comes back, what refuses."""

import base64
import io
import json
import zipfile
from collections.abc import AsyncIterator
from pathlib import Path
from uuid import UUID

import psycopg
import pytest
from psycopg.rows import DictRow
from pydantic import HttpUrl, SecretStr

from tests.conftest import someone
from tests.world.fakes import USER, Embedder, host_for
from tests.world.protocols.grpc.notes import KEY, PUBLIC, Vendor, proto, serving, spec
from vasishta.agent.tools.world.grpc import grpc
from vasishta.agent.tools.world.install import install
from vasishta.agent.tools.world.update import update
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.grpc.call import GrpcCall
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.key import Key
from vasishta.world.security.api.oauth import OAuth
from vasishta.world.security.api.public import Public
from vasishta.world.security.auth import Auth
from vasishta.world.security.credential import Credential, Secret
from vasishta.world.security.encryption import Encryption
from vasishta.world.security.registry import AuthConfig
from vasishta.world.services.install import InstallCall, Spec
from vasishta.world.services.service import Service
from vasishta.world.services.update import UpdateCall

Connection = psycopg.AsyncConnection[DictRow]
SPECS = [Spec(name="notes", file="/files/spec.json")]
NESTED = {
    "name": "top",
    "size": "9007199254740993",
    "color": "RED",
    "raw_data": "AAEC",
    "at": "2026-12-08T10:00:00Z",
    "free": {"any": [1.5, {"thing": None}]},
    "kids": [{"name": "kid", "kids": [{"name": "grandkid"}]}],
    "named": {"a": {"name": "under a"}},
}


@pytest.fixture
def vendor() -> Vendor:
    return Vendor()


@pytest.fixture
async def url(vendor: Vendor) -> AsyncIterator[str]:
    async with serving(vendor) as (_, url):
        yield url


@pytest.fixture
def host(encryption: Encryption, folder: Path) -> Host:
    return host_for(Embedder().app, encryption, files=folder)


async def installed(host: Host, connection: Connection, url: str, auth: dict[str, str]) -> None:
    (host.config.files / "spec.json").write_bytes(spec(url, auth))
    (outcome,) = await install(host, connection, USER, InstallCall(specs=SPECS, tool="grpc"))
    assert outcome.installed is not None, outcome


async def holding(
    host: Host, connection: Connection, value: str, scheme: AuthConfig | None = None
) -> UUID:
    """A user who holds this secret for the service, on its own scheme or the one given."""
    service = await Service.get(connection, "notes")
    if scheme is not None:
        await Auth.write(connection, service.id, "api", scheme)
    auth = await Auth.for_service(connection, service.id, "api")
    user = await someone(connection)
    secret = Secret(value=SecretStr(value))
    await Credential.store(connection, host.encryption, auth.id, user, secret)
    return user


@pytest.fixture
async def user(host: Host, connection: Connection, url: str) -> UUID:
    await installed(host, connection, url, KEY)
    return await holding(host, connection, "ghp_abc")


def call(method: str = "Echo", **parts: object) -> GrpcCall:
    return GrpcCall.model_validate({"service": "notes", "method": f"notes.Notes/{method}", **parts})


async def failed(host: Host, connection: Connection, user: UUID, asked: GrpcCall) -> Refused:
    with pytest.raises(Refused) as refused:
        await grpc(host, connection, user, asked)
    return refused.value


async def test_a_nested_message_goes_out_as_its_type_and_comes_back_the_same(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    response = await grpc(host, connection, user, call(message=NESTED))
    assert (response.status, response.body) == ("OK", NESTED)
    ((name, sent, told),) = vendor.seen
    assert (name, told) == ("Echo", [NESTED])
    assert sent["authorization"] == "token ghp_abc"


async def test_the_other_three_kinds_of_method(
    host: Host, connection: Connection, user: UUID
) -> None:
    two = [{"name": "a"}, {"name": "b"}]
    listed = await grpc(host, connection, user, call("List", message={"name": "a"}))
    joined = await grpc(host, connection, user, call("Join", message=two))
    chatted = await grpc(host, connection, user, call("Chat", message=two))
    assert listed.body == [{"name": "a"}]
    assert joined.body == {"name": "a b"}
    assert chatted.body == two


async def test_a_call_that_does_not_fit_is_named_and_never_sent(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    wrong = [
        (call(message={"title": "x"}), "title"),
        (call(message={"kids": [{"size": "many"}]}), "size"),
        (call("Nothing"), "notes.Notes/Nothing"),
        (call(message=[{"name": "a"}]), "an object of notes.Note"),
    ]
    for asked, said in wrong:
        refused = await failed(host, connection, user, asked)
        assert refused.refusal is Refusal.MALFORMED_CALL
        assert said in refused.message
    assert vendor.seen == []


OAUTH = OAuth(
    allowed_hosts=["127.0.0.1"],
    grant="authorization_code",
    token_url=HttpUrl("https://example.test/token"),
)
BASIC = Basic(allowed_hosts=["127.0.0.1"])
PLAIN = Key(allowed_hosts=["127.0.0.1"], place="header", name="X-Key")


async def test_each_scheme_goes_as_metadata_and_a_public_service_sends_none(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    schemes: list[tuple[AuthConfig, str, str, str]] = [
        (OAUTH, "tok", "authorization", "Bearer tok"),
        (BASIC, "u:p", "authorization", "Basic dTpw"),
        (PLAIN, "k1", "x-key", "k1"),
    ]
    for scheme, secret, name, value in schemes:
        other = await holding(host, connection, secret, scheme)
        await grpc(host, connection, other, call())
        assert vendor.seen[-1][1][name] == value
    service = await Service.get(connection, "notes")
    await Auth.write(connection, service.id, "api", Public(allowed_hosts=["127.0.0.1"]))
    await grpc(host, connection, user, call())
    assert not {"authorization", "x-key"} & set(vendor.seen[-1][1])


async def test_every_header_goes_as_written_and_never_one_beside_the_credential(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    headers = {"X-Team": "red, blue", "X-Trace-Bin": "AAEC", "Authorization": "mine"}
    await grpc(host, connection, user, call(headers=headers))
    arrived = [vendor.seen[0][1][name.lower()] for name in headers]
    assert arrived == ["red, blue", str(b"\x00\x01\x02"), "token ghp_abc"]


async def test_a_header_grpc_does_not_take_is_never_sent(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    refused = await failed(host, connection, user, call(headers={"trace-bin": "not base64!"}))
    assert refused.message == "trace-bin holds bytes; give base64"
    for headers in ({"x team": "red"}, {"x-team": "red\nblue"}, {":authority": "elsewhere"}):
        answered = await grpc(host, connection, user, call(headers=headers))
        assert (answered.status, answered.reason) == ("INTERNAL", "Invalid metadata")
    assert vendor.seen == []


async def test_the_secret_never_comes_back(host: Host, connection: Connection, user: UUID) -> None:
    echoed = await grpc(host, connection, user, call(message={"name": "secret"}))
    failing = await grpc(host, connection, user, call(message={"name": "fail"}))
    assert echoed.body == {"name": "you sent [secret]"}
    assert (failing.status, failing.reason) == ("NOT_FOUND", "no note for [secret]")


async def test_a_rejected_or_missing_credential_asks_for_sign_in(
    host: Host, connection: Connection, user: UUID
) -> None:
    private = call(message={"name": "private"})
    assert (await grpc(host, connection, user, private)).status == "OK"
    wrong = await holding(host, connection, "wrong")
    refused = await failed(host, connection, wrong, private)
    assert refused.refusal is Refusal.CREDENTIAL_REJECTED
    nobody = await someone(connection)
    refused = await failed(host, connection, nobody, private)
    assert refused.refusal is Refusal.CREDENTIAL_MISSING


@pytest.mark.usefixtures("user")
async def test_a_scheme_changed_to_one_metadata_cannot_carry_or_a_host_not_allowed_never_sends(
    host: Host, connection: Connection, vendor: Vendor
) -> None:
    query = Key(allowed_hosts=["127.0.0.1"], place="query", name="key")
    other = await holding(host, connection, "k", query)
    assert "no query" in (await failed(host, connection, other, call())).message
    elsewhere = Key(allowed_hosts=["example.test"], place="header", name="key")
    other = await holding(host, connection, "k", elsewhere)
    refused = await failed(host, connection, other, call())
    assert refused.refusal is Refusal.HOST_NOT_ALLOWED
    assert vendor.seen == []


async def test_long_bytes_and_an_oversized_body_become_files(
    host: Host, connection: Connection, user: UUID
) -> None:
    data = bytes(range(256))
    long = base64.b64encode(data).decode()
    held = {"raw_data": long, "parts": ["AAEC", long], "named": {"a": {"raw_data": long}}}
    response = await grpc(host, connection, user, call(message=held))
    assert isinstance(response.body, dict)
    file = response.body["raw_data"]
    assert isinstance(file, dict)
    assert response.body == {
        "raw_data": file,
        "parts": ["AAEC", file],
        "named": {"a": {"raw_data": file}},
    }
    assert (host.config.files / Path(str(file["path"])).name).read_bytes() == data
    big = {"name": "x" * (host.config.response_chars + 1)}
    response = await grpc(host, connection, user, call(message=big))
    assert response.body is None
    assert response.file is not None
    assert response.file.content_type == "application/json"
    assert json.loads((host.config.files / Path(response.file.path).name).read_bytes()) == big
    whole = await grpc(host, connection, user, call(message=big), offload=False)
    assert whole.body == big


@pytest.mark.usefixtures("service_id")
async def test_a_service_of_another_tool_is_not_called(host: Host, connection: Connection) -> None:
    asked = GrpcCall(service="shop", method="a.B/C")
    refused = await failed(host, connection, USER, asked)
    assert refused.message == "shop is not called over gRPC"


async def test_a_method_an_update_added_can_be_called_and_the_sign_in_stays(
    host: Host, connection: Connection, user: UUID, url: str
) -> None:
    later = call("Later", message={"name": "x"})
    assert (await failed(host, connection, user, later)).refusal is Refusal.MALFORMED_CALL
    (host.config.files / "spec.json").write_bytes(spec(url, PUBLIC, "Later"))
    dry = UpdateCall(specs=SPECS, tool="grpc", dry_run=True)
    await update(host, connection, USER, dry)
    assert (await failed(host, connection, user, later)).refusal is Refusal.MALFORMED_CALL
    (outcome,) = await update(host, connection, USER, UpdateCall(specs=SPECS, tool="grpc"))
    assert outcome.updated is not None
    assert outcome.updated.added == 1
    response = await grpc(host, connection, user, later)
    assert response.body == {"name": "x"}


def package(url: str) -> bytes:
    """A .agent file of one gRPC service, its one document carrying the vendor's .proto text."""
    api = {"tool": "grpc", "method": "notes.Notes/Echo", "message": {"name?": "string"}}
    content = {"summary": "Echo", "description": "Say it back.", "api": {**api, "proto": proto()}}
    echo = {
        "key": api["method"],
        "searchable": "Echo",
        "content": json.dumps(content),
        "hitl": False,
    }
    auth = {**PUBLIC, "allowed_hosts": ["127.0.0.1"]}
    service = {"config": {"tool": "grpc", "url": url, "version": "1"}, "auth": auth}
    manifest = {"name": "notes", "version": "1.0.0", "description": "Notes over gRPC."}
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("manifest.json", json.dumps({**manifest, "service": "service/s.json"}))
        archive.writestr("service/s.json", json.dumps({**service, "documents": [echo]}))
    return buffer.getvalue()


async def test_a_service_from_a_package_is_called_with_the_proto_text_its_document_carries(
    host: Host, connection: Connection, url: str
) -> None:
    (host.config.files / "notes.agent").write_bytes(package(url))
    asked = InstallCall(packages=["/files/notes.agent"])
    (outcome,) = await install(host, connection, USER, asked)
    assert outcome.installed is not None, outcome
    response = await grpc(host, connection, USER, call(message={"name": "hi"}))
    assert response.body == {"name": "hi"}
