"""The catalog is read and kept, a package stands as what is installed says, its file is checked."""

from dataclasses import dataclass, replace
from pathlib import Path

import pytest
from pydantic import SecretStr

from tests.conftest import Connection
from tests.world.fakes import USER, host_for, unheard
from tests.world.marketplace.stores import ADDRESS, FILE, Store, catalog, listed
from tests.world.packages.zips import manifest, packed
from vasishta.agent.tools.world.install import install
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.marketplace.catalog import (
    Kept,
    current,
    file,
    matching,
    named,
    refreshed,
    shown,
)
from vasishta.world.sandbox.files import read
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.install import InstallCall

PACKAGE = packed(manifest())


@dataclass
class Clock:
    """The time a test says it is."""

    at: float = 1000.0

    def now(self) -> float:
        return self.at


@pytest.fixture
def store() -> Store:
    return Store(files={"catalog.json": catalog(listed(PACKAGE)), FILE: PACKAGE})


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def host(store: Store, clock: Clock, encryption: Encryption, folder: Path) -> Host:
    made = host_for(store.app, encryption, files=folder, apps=folder / "apps", marketplace=ADDRESS)
    return replace(made, now=clock.now)


async def test_the_catalog_is_read_once_and_again_only_when_stale(
    host: Host, store: Store, clock: Clock
) -> None:
    kept = Kept()
    first = await current(host, kept)
    assert [one.name for one in first.packages] == ["things"]
    assert await current(host, kept) is first
    assert store.seen == [("/main/catalog.json", None)]
    store.files["catalog.json"] = catalog()
    clock.at += host.config.marketplace_fresh_s + 1
    assert (await current(host, kept)).packages == []
    assert len(store.seen) == 2


async def test_a_read_that_fails_answers_the_kept_catalog_and_refuses_with_none(
    host: Host, store: Store, clock: Clock
) -> None:
    kept = Kept()
    first = await current(host, kept)
    del store.files["catalog.json"]
    clock.at += host.config.marketplace_fresh_s + 1
    assert await current(host, kept) is first
    with pytest.raises(Refused) as told:
        await refreshed(host, kept)
    assert told.value.refusal == Refusal.UNREACHABLE
    assert kept.catalog is first
    with pytest.raises(Refused) as bare:
        await current(host, Kept())
    assert bare.value.refusal == Refusal.UNREACHABLE


async def test_no_address_set_refuses(host: Host, store: Store) -> None:
    bare = replace(host, config=host.config.model_copy(update={"marketplace": None}))
    with pytest.raises(Refused) as told:
        await refreshed(bare, Kept())
    assert told.value.refusal == Refusal.UNREACHABLE
    assert store.seen == []


async def test_a_folder_on_this_machine_is_read_as_an_address_is(
    host: Host, store: Store, folder: Path
) -> None:
    kept_at = folder / "store"
    (kept_at / "dist").mkdir(parents=True)
    (kept_at / "catalog.json").write_bytes(store.files["catalog.json"])
    (kept_at / FILE).write_bytes(PACKAGE)
    (folder / "secret.txt").write_text("the deployment's")
    local = replace(host, config=host.config.model_copy(update={"marketplace": kept_at}))
    package = (await refreshed(local, Kept())).packages[0]
    assert read(local.config, (await file(local, package)).path) == PACKAGE
    assert store.seen == []
    for path in ("dist/none.agent", "../secret.txt"):
        with pytest.raises(Refused) as told:
            await file(local, package.model_copy(update={"file": path}))
        assert told.value.refusal == Refusal.UNREACHABLE


async def test_a_file_that_is_not_a_catalog_refuses(host: Host, store: Store) -> None:
    for raw in (b"not json", b'{"packages": [{"name": "things"}]}'):
        store.files["catalog.json"] = raw
        with pytest.raises(Refused) as told:
            await refreshed(host, Kept())
        assert told.value.refusal == Refusal.PAYLOAD_INVALID


async def test_the_key_is_sent_as_a_bearer_token(host: Host, store: Store) -> None:
    config = host.config.model_copy(update={"marketplace_key": SecretStr("ghp_store")})
    await refreshed(replace(host, config=config), Kept())
    assert store.seen == [("/main/catalog.json", "Bearer ghp_store")]


async def test_packages_match_by_words_and_domain_and_one_is_found_by_name(host: Host) -> None:
    read_now = await refreshed(host, Kept())
    assert [one.name for one in matching(read_now, "", "")] == ["things"]
    assert [one.name for one in matching(read_now, "A LIST of", "Productivity")] == ["things"]
    assert matching(read_now, "weather", "") == []
    assert matching(read_now, "", "Weather") == []
    assert named(read_now, "things").version == "1.2.0"
    with pytest.raises(Refused) as told:
        named(read_now, "nothing")
    assert told.value.refusal == Refusal.UNKNOWN_SERVICE


async def test_a_package_stands_as_what_is_installed_says(
    host: Host, connection: Connection
) -> None:
    packages = (await refreshed(host, Kept())).packages
    assert [one.standing for one in await shown(connection, packages)] == ["none"]
    kept_file = await file(host, packages[0])
    done = await install(host, connection, USER, InstallCall(packages=[kept_file.path]))
    assert done[0].installed is not None
    assert [one.standing for one in await shown(connection, packages)] == ["installed"]
    newer = packages[0].model_copy(update={"version": "1.3.0"})
    assert [one.standing for one in await shown(connection, [newer])] == ["update"]
    service = packages[0].service
    assert service is not None
    other = service.model_copy(update={"sha256": "sha256:another"})
    changed = packages[0].model_copy(update={"service": other})
    assert [one.standing for one in await shown(connection, [changed])] == ["update"]


async def test_a_file_is_kept_only_when_it_is_the_one_the_catalog_lists(
    host: Host, store: Store
) -> None:
    package = (await refreshed(host, Kept())).packages[0]
    kept_file = await file(host, package)
    assert kept_file.path.endswith(".agent")
    assert (kept_file.bytes, kept_file.name) == (len(PACKAGE), "things-1.2.0.agent")
    assert read(host.config, kept_file.path) == PACKAGE
    store.files[FILE] = PACKAGE + b"more"
    with pytest.raises(Refused) as longer:
        await file(host, package)
    assert longer.value.refusal == Refusal.PAYLOAD_INVALID
    store.files[FILE] = bytes(len(PACKAGE))
    with pytest.raises(Refused) as other:
        await file(host, package)
    assert other.value.refusal == Refusal.PAYLOAD_INVALID
    seen = len(store.seen)
    over = package.model_copy(update={"bytes": host.config.package_bytes + 1})
    with pytest.raises(Refused) as large:
        await file(host, over)
    assert large.value.refusal == Refusal.TOO_LARGE
    assert len(store.seen) == seen


async def test_an_address_that_is_not_there_refuses(encryption: Encryption) -> None:
    away = host_for(unheard, encryption, marketplace=ADDRESS)
    with pytest.raises(Refused, match="did not answer") as refused:
        await refreshed(away, Kept())
    assert refused.value.refusal is Refusal.UNREACHABLE
