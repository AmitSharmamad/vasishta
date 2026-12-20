"""A package installs through the one install tool: both halves written, reviewed, and removed."""

import hashlib
import json
from pathlib import Path

import pytest

from tests.conftest import Connection
from tests.world.fakes import USER, Embedder, host_for
from tests.world.packages.zips import APP, BACKEND, COMPOSE, FILES, PAGE, manifest, packed
from vasishta.agent.tools.world.install import install
from vasishta.agent.tools.world.uninstall import uninstall
from vasishta.host import Host
from vasishta.world.apps.registry import APPS, listed, registered
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.auth import Auth
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.document import Document
from vasishta.world.services.install import InstallCall, Spec, review
from vasishta.world.services.service import Service
from vasishta.world.services.uninstall import UninstallCall

PACKAGE = "/files/things.agent"


@pytest.fixture
def files(folder: Path) -> Path:
    (folder / "things.agent").write_bytes(packed(manifest()))
    return folder


@pytest.fixture
def embedder() -> Embedder:
    return Embedder()


@pytest.fixture
def host(embedder: Embedder, encryption: Encryption, files: Path) -> Host:
    return host_for(
        embedder.app, encryption, files=files, apps=files / "apps", backends=files / "backends"
    )


def call(*paths: str, dry_run: bool = False) -> InstallCall:
    return InstallCall(packages=list(paths or (PACKAGE,)), dry_run=dry_run)


async def package_rows(connection: Connection) -> list[tuple[str, str | None, str | None]]:
    rows = await listed(connection)
    return [(row.name, row.version, row.entry) for row in rows if row.origin == "package"]


async def test_a_package_writes_its_service_and_its_app_under_one_name(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    (outcome,) = await install(host, connection, USER, call())
    assert outcome.installed is not None, outcome
    done = outcome.installed
    assert (done.name, done.version, done.app, done.auth, done.documents) == (
        "things",
        "1.2.0",
        True,
        "key",
        2,
    )
    service = await Service.get(connection, "things")
    assert (
        service.config.model_dump()["hash"]
        == hashlib.sha256(FILES["service/service.json"]).hexdigest()
    )
    assert service.spec == FILES["service/service.json"].decode()
    auth = await Auth.for_service(connection, service.id, "api")
    assert auth.config.model_dump()["allowed_hosts"] == ["api.example.test"]
    documents = await Document.for_service(connection, service.id)
    assert [d.key for d in documents] == ["GET /things", "POST /things"]
    assert embedder.seen[0] == ["List things", "Make a thing"]
    assert await package_rows(connection) == [("things", "1.2.0", "index.html")]
    assert "things: Things: a list of them" in embedder.seen[1][0]
    assert (host.config.apps / "things" / "index.html").read_bytes() == PAGE
    assert (host.config.apps / "things" / "app.js").is_file()


async def test_a_dry_run_reports_both_halves_and_writes_nothing(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    (outcome,) = await install(host, connection, USER, call(dry_run=True))
    assert outcome.installed is not None
    assert (outcome.installed.written, outcome.installed.app, outcome.installed.documents) == (
        False,
        True,
        2,
    )
    assert embedder.seen == []
    assert await package_rows(connection) == []
    assert not (host.config.apps / "things").exists()
    with pytest.raises(Refused):
        await Service.get(connection, "things")


async def test_an_app_that_opens_no_type_is_reviewed_without_one(host: Host, files: Path) -> None:
    plain = manifest(name="plain", service=None, app={**APP, "opens": [], "default_for": []})
    (files / "plain.agent").write_bytes(packed(plain))
    text = review(host, call("/files/plain.agent"))
    assert "An app, run in its own sandboxed window" in text


async def test_the_review_says_what_each_half_asks(host: Host) -> None:
    text = review(host, call())
    assert "Install package 'things' 1.2.0" in text
    assert "Reaches api.example.test and no other host" in text
    assert "Signs in with key" in text
    assert "2 documents" in text
    assert "An app that opens things, application/x-thing, run in its own sandboxed window" in text


async def test_an_app_alone_installs_registers_and_is_removed_with_its_files(
    host: Host, connection: Connection, files: Path
) -> None:
    (files / "face.agent").write_bytes(
        packed(manifest(name="face", service=None), {"app/index.html": PAGE})
    )
    (outcome,) = await install(host, connection, USER, call("/files/face.agent"))
    assert outcome.installed is not None
    assert (outcome.installed.auth, outcome.installed.documents, outcome.installed.app) == (
        "none",
        0,
        True,
    )
    assert await package_rows(connection) == [("face", "1.2.0", "index.html")]
    with pytest.raises(Refused):
        await Service.get(connection, "face")
    (gone,) = await uninstall(host, connection, USER, UninstallCall(names=["face"]))
    assert gone.removed
    assert await package_rows(connection) == []
    assert not (host.config.apps / "face").exists()
    (twice,) = await uninstall(host, connection, USER, UninstallCall(names=["face"]))
    assert (twice.removed, twice.refusal) == (False, Refusal.UNKNOWN_SERVICE)


async def test_installing_again_replaces_and_a_boot_leaves_the_package_alone(
    host: Host, connection: Connection, files: Path, embedder: Embedder
) -> None:
    await install(host, connection, USER, call())
    newer = manifest(version="1.3.0", app={**APP, "opens": ["things"]})
    files_now = {
        "service/service.json": FILES["service/service.json"],
        "app/index.html": b"<p>new</p>",
    }
    (files / "things.agent").write_bytes(packed(newer, files_now))
    (outcome,) = await install(host, connection, USER, call())
    assert outcome.installed is not None
    assert outcome.installed.version == "1.3.0"
    assert await package_rows(connection) == [("things", "1.3.0", "index.html")]
    assert (host.config.apps / "things" / "index.html").read_bytes() == b"<p>new</p>"
    assert not (host.config.apps / "things" / "app.js").exists()
    assert [len(seen) for seen in embedder.seen] == [2, 1, 1]  # the unchanged documents embed once
    await registered(host, connection)
    assert await package_rows(connection) == [("things", "1.3.0", "index.html")]
    assert len(await listed(connection)) == len(APPS) + 1
    (gone,) = await uninstall(host, connection, USER, UninstallCall(names=["things"]))
    assert gone.removed
    with pytest.raises(Refused):
        await Service.get(connection, "things")


async def test_installing_again_keeps_the_config_and_sign_in_and_replaces_documents_and_app(
    host: Host, connection: Connection, files: Path
) -> None:
    await install(host, connection, USER, call())
    before = await Service.get(connection, "things")
    service = json.loads(FILES["service/service.json"])
    service["config"]["url"] = "https://other.example.test/v2"
    service["auth"]["allowed_hosts"] = ["other.example.test"]
    service["documents"] = service["documents"][:1]
    text = json.dumps(service).encode()
    newer = manifest(version="1.3.0", app={**APP, "icon": "app/icon.svg"})
    files_now = {"service/service.json": text, "app/index.html": PAGE, "app/icon.svg": b"<svg/>"}
    (files / "things.agent").write_bytes(packed(newer, files_now))
    (outcome,) = await install(host, connection, USER, call())
    assert outcome.installed is not None, outcome
    after = await Service.get(connection, "things")
    config = after.config.model_dump(mode="json")
    assert (after.id, after.spec) == (before.id, text.decode())
    assert (config["url"], config["hash"]) == (
        "https://api.example.test/v1",
        hashlib.sha256(text).hexdigest(),
    )
    auth = await Auth.for_service(connection, after.id, "api")
    assert auth.config.model_dump()["allowed_hosts"] == ["api.example.test"]
    assert [d.key for d in await Document.for_service(connection, after.id)] == ["GET /things"]
    (row,) = [row for row in await listed(connection) if row.origin == "package"]
    assert (row.version, row.icon, row.service_id) == ("1.3.0", "icon.svg", after.id)
    assert (host.config.apps / "things" / "icon.svg").read_bytes() == b"<svg/>"


async def test_a_service_uninstalled_on_its_own_leaves_the_app_unlinked(
    host: Host, connection: Connection
) -> None:
    await install(host, connection, USER, call())
    await Service.remove(connection, "things")
    assert [
        (row.name, row.service_id) for row in await listed(connection) if row.origin == "package"
    ] == [("things", None)]


async def test_a_backend_is_unpacked_and_started_as_its_package_installs(
    host: Host, connection: Connection, files: Path
) -> None:
    backed = {**FILES, "backend/compose.yaml": COMPOSE}
    (files / "things.agent").write_bytes(packed(manifest(backend=BACKEND), backed))
    (outcome,) = await install(host, connection, USER, call())
    assert outcome.installed is not None, outcome
    folder = files / "backends" / "things" / "backend"
    assert (folder / "compose.yaml").read_bytes() == COMPOSE
    assert (folder / "started").is_file()


async def test_a_backend_that_does_not_start_refuses_and_nothing_is_written(
    host: Host, connection: Connection, files: Path
) -> None:
    failing = {"run": "false", "stop": "true"}
    (files / "things.agent").write_bytes(packed(manifest(backend=failing)))
    (outcome,) = await install(host, connection, USER, call())
    assert (outcome.refusal, outcome.message) == (Refusal.UNREACHABLE, "`false` failed: ")
    with pytest.raises(Refused):
        await Service.get(connection, "things")
    assert await package_rows(connection) == []


async def test_uninstalling_stops_the_backend_where_it_ran_and_removes_its_folder(
    host: Host, connection: Connection, files: Path
) -> None:
    (files / "things.agent").write_bytes(packed(manifest(backend=BACKEND)))
    await install(host, connection, USER, call())
    (gone,) = await uninstall(host, connection, USER, UninstallCall(names=["things"]))
    assert gone.removed, gone
    assert (files / "backends" / "stopped").is_file()
    assert not (files / "backends" / "things").exists()


async def test_a_bad_package_takes_only_itself_down_and_is_named_by_its_file(
    host: Host, connection: Connection, files: Path
) -> None:
    (files / "bad.agent").write_bytes(b"not a zip")
    outcomes = await install(host, connection, USER, call("/files/bad.agent", PACKAGE))
    assert [(o.name, o.installed is not None, o.refusal) for o in outcomes] == [
        ("bad.agent", False, Refusal.PAYLOAD_INVALID),
        ("things", True, None),
    ]


def test_the_call_needs_a_list_and_specs_need_their_tool() -> None:
    with pytest.raises(ValueError, match="give specs, packages, or both"):
        InstallCall()
    with pytest.raises(ValueError, match="reached by tool"):
        InstallCall(specs=[Spec(name="x", file="/files/x.json")])
    with pytest.raises(ValueError, match="tool is one of"):
        InstallCall(packages=[PACKAGE], tool="soap")
