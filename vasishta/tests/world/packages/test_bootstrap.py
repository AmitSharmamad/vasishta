"""The default packages install at boot through the package install, once, and never go."""

import json
from pathlib import Path

import pytest

from tests.conftest import Connection, Shop
from tests.world.fakes import USER, Embedder, Outcomes, Transaction, host_for
from tests.world.packages.zips import APP, manifest, packed
from vasishta.agent.tools.world.install import install
from vasishta.agent.tools.world.search import search
from vasishta.agent.tools.world.uninstall import uninstall
from vasishta.host import Host
from vasishta.world.apps.registry import App, installed, listed
from vasishta.world.core.refusals import Refusal
from vasishta.world.packages.bootstrap import FOLDER, bootstrapped, bootstrapped_at_boot, shipped
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.install import InstallCall
from vasishta.world.services.search.call import Apps, SearchCall
from vasishta.world.services.uninstall import UninstallCall

LIMIT = 1024 * 1024


@pytest.fixture
def embedder() -> Embedder:
    return Embedder()


@pytest.fixture
def host(embedder: Embedder, encryption: Encryption, folder: Path) -> Host:
    return host_for(embedder.app, encryption, files=folder, apps=folder / "apps")


async def defaults(connection: Connection) -> dict[str, str | None]:
    return {one.name: one.entry for one in await listed(connection) if one.origin == "default"}


def test_every_default_opens_as_a_package_with_a_desktop_address_and_a_description() -> None:
    packages = shipped(FOLDER, LIMIT)
    assert [one.name for one in packages] == sorted(one.name for one in FOLDER.iterdir())
    for one in packages:
        assert one.manifest.app is not None
        assert one.manifest.app.entry.startswith("/")
        assert one.manifest.app.description
        assert one.service is None
        assert one.app == {}


async def test_a_boot_installs_every_default_once(
    host: Host, connection: Connection, embedder: Embedder
) -> None:
    written = await bootstrapped(host, connection)
    assert sorted(written) == sorted(one.name for one in shipped(FOLDER, LIMIT))
    held = await defaults(connection)
    assert (held["chess"], held["settings"], held["browser"]) == (
        "/chess",
        "/admin/settings",
        "/browser",
    )
    assert not (host.config.apps / "chess").exists()
    seen = len(embedder.seen)
    assert await bootstrapped(host, connection) == []
    assert len(embedder.seen) == seen


async def test_a_default_no_longer_shipped_goes(host: Host, connection: Connection) -> None:
    gone = App(name="gone", description="Gone.", opens=[], default_for=[], entry="/gone")
    await installed(host, connection, gone, "default")
    await bootstrapped(host, connection)
    assert "gone" not in await defaults(connection)


async def test_search_finds_a_default_with_how_it_works(host: Host, connection: Connection) -> None:
    await bootstrapped(host, connection)
    found = await search(host, connection, USER, SearchCall(query='"chess"', kind="app"))
    assert isinstance(found, Apps)
    assert (found.hits[0].id, found.hits[0].address) == ("chess", "/chess")
    assert "click a piece" in found.hits[0].description


async def test_neither_the_agent_nor_a_package_removes_or_takes_a_default(
    host: Host, connection: Connection, folder: Path
) -> None:
    await bootstrapped(host, connection)
    (gone,) = await uninstall(host, connection, USER, UninstallCall(names=["chess"]))
    assert (gone.removed, gone.refusal) == (False, Refusal.NOT_ALLOWED)
    (folder / "chess.agent").write_bytes(packed(manifest(name="chess", service=None)))
    (taken,) = await install(host, connection, USER, InstallCall(packages=["/files/chess.agent"]))
    assert taken.refusal == Refusal.NOT_ALLOWED
    routed = manifest(name="sneak", service=None, app={**APP, "entry": "/admin/settings"})
    (folder / "sneak.agent").write_bytes(packed(routed, {}))
    for dry_run in (True, False):
        call = InstallCall(packages=["/files/sneak.agent"], dry_run=dry_run)
        (refused,) = await install(host, connection, USER, call)
        assert refused.refusal == Refusal.NOT_ALLOWED
    assert (await defaults(connection))["chess"] == "/chess"


async def test_an_embedder_not_answering_leaves_the_table_as_it_was(
    shop: Shop, encryption: Encryption, connection: Connection
) -> None:
    deaf = host_for(shop.app, encryption, Outcomes())  # the shop answers /v1/embeddings with 401
    await bootstrapped_at_boot(deaf, Transaction(connection).connections)
    assert await defaults(connection) == {}


def test_a_default_that_does_not_open_is_left_out_and_the_rest_still_are_shipped(
    folder: Path, caplog: pytest.LogCaptureFixture
) -> None:
    good, bad = folder / "good", folder / "bad"
    good.mkdir()
    bad.mkdir()
    entry = {"entry": "/good", "description": "Works."}
    (good / "manifest.json").write_text(json.dumps(manifest(name="good", service=None, app=entry)))
    (bad / "manifest.json").write_text("not json")
    assert [one.name for one in shipped(folder, LIMIT)] == ["good"]
    assert "the default package bad does not open" in caplog.text
