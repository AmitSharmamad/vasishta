"""GET /apps lists every app, and a package's files come down sandboxed by header."""

from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI

from tests.conftest import Connection, Shop
from tests.world.fakes import (
    Embedder,
    Outcomes,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    signed_in,
)
from tests.world.packages.zips import PAGE, SCRIPT, manifest, packed
from vasishta.agent.http.server import application
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.host import Host
from vasishta.world.apps.registry import APPS, registered
from vasishta.world.packages.install import installed
from vasishta.world.packages.manifest import opened
from vasishta.world.security.encryption import Encryption


@pytest.fixture
def host(shop: Shop, encryption: Encryption, folder: Path) -> Host:
    del shop
    return host_for(Embedder().app, encryption, Outcomes(), files=folder, apps=folder / "apps")


@pytest.fixture
async def app(host: Host, connection: Connection) -> FastAPI:
    await registered(host, connection)
    await installed(host, connection, opened(packed(manifest()), host.config.package_bytes))
    connections = Transaction(connection).connections
    kept = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, Scripted(replies=[]), kept)
    return application(host, connections, graph)


@pytest.fixture
async def client(app: FastAPI) -> httpx.AsyncClient:
    return await signed_in(app)


async def test_every_app_is_listed_with_where_it_came_from(client: httpx.AsyncClient) -> None:
    answer = await client.get("/apps")
    assert answer.status_code == 200
    rows = {row["name"]: row for row in answer.json()}
    assert len(rows) == len(APPS) + 1
    assert rows["Gallery"]["origin"] == "desktop"
    assert (rows["Gallery"]["version"], rows["Gallery"]["entry"]) == (None, None)
    things = rows["things"]
    assert (things["origin"], things["version"], things["entry"]) == (
        "package",
        "1.2.0",
        "index.html",
    )
    assert (things["opens"], things["default_for"]) == (
        ["things", "application/x-thing"],
        ["things"],
    )


async def test_a_package_file_comes_down_sandboxed_and_nothing_else_does(
    client: httpx.AsyncClient, app: FastAPI, folder: Path
) -> None:
    """Behind sign-in like every route; a name climbs out of apps/ no more than a path does."""
    unsigned = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://agent")
    assert (await unsigned.get("/apps/things/app.js")).status_code == 401
    assert (await unsigned.get("/apps")).status_code == 401
    (folder / "secret.txt").write_text("the deployment's")
    for name in ("%2e%2e", ".%2e", "%2e."):
        beside = await client.get(f"/apps/{name}/secret.txt")
        assert (beside.status_code, beside.json()["refusal"]) == (422, "malformed_call"), name
    page = await client.get("/apps/things/index.html")
    assert (page.status_code, page.content) == (200, PAGE)
    assert page.headers["content-security-policy"] == "sandbox allow-scripts"
    assert page.headers["cache-control"] == "no-cache"
    assert page.headers["content-type"].startswith("text/html")
    script = await client.get("/apps/things/app.js")
    assert (script.status_code, script.content) == (200, SCRIPT)
    missing = await client.get("/apps/things/none.js")
    assert (missing.status_code, missing.json()["refusal"]) == (422, "malformed_call")
    climbing = await client.get("/apps/things/..%2F..%2Fthings.agent")
    assert climbing.status_code == 422
    other = await client.get("/apps/nothing/index.html")
    assert other.status_code == 422
