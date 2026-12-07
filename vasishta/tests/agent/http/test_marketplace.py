"""The marketplace routes: listed and searched, read again, and a file the install tool takes."""

from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI

from tests.conftest import Connection
from tests.world.fakes import Outcomes, Scripted, Transaction, graph_over, host_for, signed_in
from tests.world.marketplace.stores import ADDRESS, FILE, Store, catalog, listed
from tests.world.packages.zips import manifest, packed
from vasishta.agent.http.server import application
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.host import Host
from vasishta.world.security.encryption import Encryption

PACKAGE = packed(manifest())


@pytest.fixture
def store() -> Store:
    return Store(files={"catalog.json": catalog(listed(PACKAGE)), FILE: PACKAGE})


@pytest.fixture
def host(store: Store, encryption: Encryption, folder: Path) -> Host:
    return host_for(
        store.app, encryption, Outcomes(), files=folder, apps=folder / "apps", marketplace=ADDRESS
    )


@pytest.fixture
def app(host: Host, connection: Connection) -> FastAPI:
    connections = Transaction(connection).connections
    kept = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, Scripted(replies=[]), kept)
    return application(host, connections, graph)


@pytest.fixture
async def client(app: FastAPI) -> httpx.AsyncClient:
    return await signed_in(app)


async def test_packages_are_listed_searched_and_one_read_in_full(
    client: httpx.AsyncClient, app: FastAPI
) -> None:
    unsigned = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://agent")
    assert (await unsigned.get("/marketplace")).status_code == 401
    page = (await client.get("/marketplace")).json()
    assert (page["count"], page["total"], page["offset"]) == (1, 1, 0)
    things = page["packages"][0]
    assert (things["name"], things["version"], things["standing"]) == ("things", "1.2.0", "none")
    assert (things["service"]["auth"], things["service"]["documents"]) == ("key", 2)
    found = (
        await client.get("/marketplace", params={"q": "list", "domain": "Productivity"})
    ).json()
    assert found["total"] == 1
    assert (await client.get("/marketplace", params={"q": "weather"})).json()["total"] == 0
    assert (await client.get("/marketplace", params={"offset": 1})).json()["count"] == 0
    assert (await client.get("/marketplace/things")).json() == things
    missing = await client.get("/marketplace/nothing")
    assert (missing.status_code, missing.json()["refusal"]) == (404, "unknown_service")


async def test_refresh_reads_the_catalog_again_now(client: httpx.AsyncClient, store: Store) -> None:
    assert (await client.get("/marketplace")).json()["total"] == 1
    store.files["catalog.json"] = catalog()
    assert (await client.get("/marketplace")).json()["total"] == 1
    assert (await client.post("/marketplace/refresh")).json() == {"packages": 0}
    assert (await client.get("/marketplace")).json()["total"] == 0


async def test_a_kept_file_installs_through_the_install_tool_and_then_stands_installed(
    client: httpx.AsyncClient,
) -> None:
    kept = await client.post("/marketplace/things/file")
    assert kept.status_code == 200
    call = {"reason": "Install a package from the Store", "packages": [kept.json()["path"]]}
    held = await client.post("/tools/install", json=call)
    assert held.status_code == 202
    done = await client.post(f"/tools/pending/{held.json()['pending']}", json={"approve": True})
    assert done.json()[0]["installed"]["name"] == "things"
    assert (await client.get("/marketplace/things")).json()["standing"] == "installed"
    gone = await client.post(
        "/tools/uninstall", json={"reason": "Uninstall a package", "names": ["things"]}
    )
    removed = await client.post(f"/tools/pending/{gone.json()['pending']}", json={"approve": True})
    assert removed.json()[0]["removed"] is True
    assert (await client.get("/marketplace/things")).json()["standing"] == "none"


async def test_a_file_the_catalog_does_not_list_is_not_kept(
    client: httpx.AsyncClient, store: Store
) -> None:
    store.files[FILE] = bytes(len(PACKAGE))
    wrong = await client.post("/marketplace/things/file")
    assert (wrong.status_code, wrong.json()["refusal"]) == (422, "payload_invalid")
    missing = await client.post("/marketplace/nothing/file")
    assert (missing.status_code, missing.json()["refusal"]) == (404, "unknown_service")
