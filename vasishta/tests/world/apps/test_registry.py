"""The apps registered at boot: the table equal to the file, embedded once, left alone when deaf."""

import json
from pathlib import Path

from tests.conftest import Connection, Shop
from tests.world.fakes import Embedder, Outcomes, Transaction, host_for
from vasishta.world.apps.registry import (
    APPS,
    FILE,
    HANDS_OFF,
    App,
    load,
    registered,
    registered_at_boot,
)
from vasishta.world.security.encryption import Encryption

GALLERY = next(app for app in APPS if app.name == "Gallery")
CHART = App(name="Chart", description="A chart.", opens=["chart.json"], default_for=[])
HELD = "SELECT name, model, default_for FROM world.apps ORDER BY name"


async def rows(connection: Connection) -> list[tuple[str, str, list[str]]]:
    cursor = await connection.execute(HELD)
    return [(r["name"], r["model"], r["default_for"]) for r in await cursor.fetchall()]


def test_the_shipped_file_loads_as_the_desktop_exported_it() -> None:
    assert [row["name"] for row in json.loads(FILE.read_text())] == [app.name for app in APPS]
    assert "pdf" in GALLERY.opens
    assert "pdf" in GALLERY.default_for
    assert all(set(app.default_for) <= set(app.opens) for app in APPS)
    assert all(app.control is None for app in APPS)


def test_every_name_on_the_hands_off_list_is_an_apps() -> None:
    shipped = (FILE.parents[1] / "packages" / "defaults").glob("*/manifest.json")
    names = {json.loads(one.read_text())["name"] for one in shipped}
    assert names | {app.name for app in APPS} >= HANDS_OFF


def test_load_reads_any_file_of_apps(folder: Path) -> None:
    path = folder / "apps.json"
    path.write_text(json.dumps([CHART.model_dump()]))
    assert load(path) == (CHART,)


async def test_the_table_is_made_equal_to_the_file_and_embeds_only_what_changed(
    encryption: Encryption, connection: Connection
) -> None:
    embedder = Embedder()
    host = host_for(embedder.app, encryption, Outcomes())
    model = host.config.embedder.model
    assert await registered(host, connection) == list(APPS)
    assert await rows(connection) == sorted((a.name, model, a.default_for) for a in APPS)
    assert embedder.seen == [[app.text() for app in APPS]]
    assert await registered(host, connection) == []
    assert len(embedder.seen) == 1
    changed = GALLERY.model_copy(update={"default_for": ["pdf"]})
    assert await registered(host, connection, (changed,)) == [changed]
    assert embedder.seen[-1] == [changed.text()]
    assert await rows(connection) == [("Gallery", model, ["pdf"])]
    renamed = host.config.embedder.model_copy(update={"model": "other"})
    other = host_for(embedder.app, encryption, Outcomes(), embedder=renamed)
    assert await registered(other, connection, (changed,)) == [changed]
    assert await rows(connection) == [("Gallery", "other", ["pdf"])]


async def test_an_embedder_not_answering_leaves_the_table_as_it_was(
    shop: Shop, encryption: Encryption, connection: Connection
) -> None:
    deaf = host_for(shop.app, encryption, Outcomes())  # the shop answers /v1/embeddings with 401
    await registered_at_boot(deaf, Transaction(connection).connections)
    assert await rows(connection) == []
