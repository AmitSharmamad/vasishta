"""The edges of installing: a bad name, a spec too big or not text, an embedder that fails."""

import json
from dataclasses import replace
from pathlib import Path

import psycopg
import pytest
from psycopg.rows import DictRow
from pydantic import ValidationError

from tests.world.fakes import USER, Receive, Scope, Send, body_of, host_for, reply, unheard
from vasishta.agent.tools.world.install import install
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.install import InstallCall, Spec, review
from vasishta.world.services.publish import describe
from vasishta.world.services.service import Service
from vasishta.world.services.uninstall import UninstallCall
from vasishta.world.services.uninstall import review as uninstall_review

Connection = psycopg.AsyncConnection[DictRow]
SPEC = json.dumps(
    {
        "openapi": "3.1.0",
        "info": {"version": "1"},
        "servers": [{"url": "https://api.example.test"}],
        "paths": {"/a": {"get": {"summary": "A"}}},
    }
).encode()


async def broken(scope: Scope, receive: Receive, send: Send) -> None:
    """An embedder that answers with the wrong shape, or not at all."""
    del scope
    request = json.loads(await body_of(receive))
    if "wrong" in request["input"][0]:
        await reply(send, 200, b"application/json", b'{"data": []}')
    else:
        await reply(send, 500, b"text/plain", b"down")


@pytest.fixture
def files(folder: Path) -> Path:
    (folder / "spec.json").write_bytes(SPEC)
    return folder


@pytest.fixture
def host(encryption: Encryption, files: Path) -> Host:
    return host_for(broken, encryption, files=files)


@pytest.mark.parametrize("name", ["", "9lives", "Up", "a b", "a.b"])
def test_a_name_must_be_plain(name: str) -> None:
    with pytest.raises(ValidationError):
        Spec(name=name, file="/files/spec.json")


def test_a_tool_without_a_plug_is_not_a_call() -> None:
    with pytest.raises(ValidationError):
        InstallCall(specs=[Spec(name="a", file="/files/spec.json")], tool="postgres")


def test_a_spec_too_large_or_not_text_is_refused(host: Host, files: Path) -> None:
    (files / "huge.json").write_bytes(b"x" * (host.config.spec_bytes + 1))
    with pytest.raises(Refused) as big:
        review(host, InstallCall(specs=[Spec(name="a", file="/files/huge.json")], tool="rest"))
    assert big.value.refusal is Refusal.TOO_LARGE
    (files / "bytes.json").write_bytes(b"\xff\xfe")
    with pytest.raises(Refused) as binary:
        review(host, InstallCall(specs=[Spec(name="a", file="/files/bytes.json")], tool="rest"))
    assert binary.value.refusal is Refusal.PAYLOAD_INVALID


def test_a_tool_that_is_not_installed_from_a_spec_refuses() -> None:
    with pytest.raises(Refused) as refused:
        describe("postgres", "create table t (id int)")
    assert refused.value.refusal is Refusal.MALFORMED_CALL


async def test_an_embedder_that_fails_fails_the_install_whole(
    host: Host, connection: Connection
) -> None:
    asked = InstallCall(specs=[Spec(name="a", file="/files/spec.json")], tool="rest")
    (outcome,) = await install(host, connection, USER, asked)
    assert (outcome.installed, outcome.refusal) == (None, Refusal.UNREACHABLE)


async def test_an_embedder_answering_the_wrong_shape_is_unreachable(
    host: Host, connection: Connection, files: Path
) -> None:
    (files / "spec.json").write_bytes(SPEC.replace(b'"summary": "A"', b'"summary": "wrong"'))
    asked = InstallCall(specs=[Spec(name="a", file="/files/spec.json")], tool="rest")
    (outcome,) = await install(host, connection, USER, asked)
    assert (outcome.installed, outcome.refusal) == (None, Refusal.UNREACHABLE)


async def test_installed_lists_by_name_and_uninstall_review_names_the_service(
    connection: Connection,
) -> None:
    assert await Service.installed(connection) == []
    with pytest.raises(Refused):
        await uninstall_review(connection, UninstallCall(names=["nothing"]))


async def test_an_embedder_that_is_not_there_is_unreachable(encryption: Encryption) -> None:
    with pytest.raises(Refused, match="did not answer") as refused:
        await host_for(unheard, encryption).embed(["a"])
    assert refused.value.refusal is Refusal.UNREACHABLE


def test_a_package_too_large_is_refused_unread(host: Host, files: Path) -> None:
    small = replace(host, config=host.config.model_copy(update={"package_bytes": 3}))
    (files / "big.agent").write_bytes(b"four")
    with pytest.raises(Refused) as refused:
        review(small, InstallCall(packages=["/files/big.agent"]))
    assert refused.value.refusal is Refusal.TOO_LARGE


@pytest.mark.usefixtures("service_id")
async def test_the_uninstall_review_has_a_line_for_each_service(connection: Connection) -> None:
    said = await uninstall_review(connection, UninstallCall(names=["shop"]))
    assert said == "Uninstall service 'shop' and everything stored for it"
