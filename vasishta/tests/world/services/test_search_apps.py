"""Search with kind app ranks every installed app by the same sides, each with its service."""

from pathlib import Path

import psycopg
import pytest
from psycopg.rows import DictRow
from pydantic import ValidationError

from tests.world.fakes import USER, Embedder, host_for
from tests.world.packages.zips import PAGE, manifest, packed
from vasishta.agent.providers.langchain.tools import seen
from vasishta.agent.tools.world.install import install
from vasishta.agent.tools.world.search import search
from vasishta.host import Host
from vasishta.world.apps.registry import APPS, registered
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.install import InstallCall
from vasishta.world.services.search.call import Apps, Found, SearchCall

Connection = psycopg.AsyncConnection[DictRow]


@pytest.fixture
async def host(connection: Connection, encryption: Encryption, folder: Path) -> Host:
    (folder / "things.agent").write_bytes(packed(manifest()))
    (folder / "face.agent").write_bytes(
        packed(manifest(name="face", service=None), {"app/index.html": PAGE})
    )
    host = host_for(Embedder().app, encryption, files=folder, apps=folder / "apps")
    packages = ["/files/things.agent", "/files/face.agent"]
    await install(host, connection, USER, InstallCall(packages=packages))
    await registered(host, connection)
    return host


def test_a_search_is_for_documents_unless_it_asks_for_apps() -> None:
    assert SearchCall(query="x").kind == "document"
    assert SearchCall(query="x", kind="app").kind == "app"
    with pytest.raises(ValidationError):
        SearchCall.model_validate({"query": "x", "kind": "window"})


async def test_words_rank_every_app_the_desktops_and_the_packages_each_with_its_service(
    host: Host, connection: Connection
) -> None:
    call = SearchCall(query="a list", kind="app", limit=10)
    found = await search(host, connection, USER, call)
    assert isinstance(found, Apps)
    assert found.side == "dense"
    assert found.total == len(APPS) + 2
    every = await search(host, connection, USER, call.model_copy(update={"offset": 10}))
    assert isinstance(every, Apps)
    services = {hit.id: hit.service for hit in [*found.hits, *every.hits]}
    assert (services["things"], services["face"], services["Text Editor"]) == ("things", None, None)
    shown = found.model_dump(mode="json")["hits"]
    assert all(hit["id"].startswith("app#") for hit in shown)
    assert seen(found) == {}


async def test_a_service_name_alone_lists_its_app(host: Host, connection: Connection) -> None:
    found = await search(host, connection, USER, SearchCall(query="things", kind="app"))
    assert isinstance(found, Apps)
    assert (found.side, found.services) == ("listing", ["things"])
    assert [(hit.id, hit.opens) for hit in found.hits] == [
        ("things", ["things", "application/x-thing"])
    ]


async def test_a_literal_query_matches_the_apps_words(host: Host, connection: Connection) -> None:
    found = await search(host, connection, USER, SearchCall(query='"window"', kind="app"))
    assert isinstance(found, Apps)
    assert found.side == "lexical"
    assert {hit.id for hit in found.hits} == {"face", "things"}
    played = await search(host, connection, USER, SearchCall(query='"video"', kind="app"))
    assert isinstance(played, Apps)
    assert [hit.id for hit in played.hits] == ["Videos"]
    missed = await search(host, connection, USER, SearchCall(query='"telescope"', kind="app"))
    assert isinstance(missed, Apps)
    assert missed.hits == []


async def test_documents_stay_the_default_answer(host: Host, connection: Connection) -> None:
    found = await search(host, connection, USER, SearchCall(query="things"))
    assert isinstance(found, Found)
    assert [hit.key for hit in found.hits] == ["GET /things", "POST /things"]
