"""The desktop's routes: an act taken by the page that listens, and its screen handed back."""

import asyncio

import httpx
import pytest

from tests.conftest import Connection
from tests.world.fakes import (
    USER,
    Embedder,
    Scripted,
    Transaction,
    graph_over,
    host_for,
    signed_in,
)
from vasishta.agent.http.server import application
from vasishta.computer_use.call import MouseCall
from vasishta.host import Host
from vasishta.world.security.encryption import Encryption

CONTROL = {"role": "button", "name": "Save", "value": None, "x": 5, "y": 6}
SCREEN = {"landed": "Save", "window": "Calendar", "text": "Team lunch", "controls": [CONTROL]}


@pytest.fixture
def host(encryption: Encryption) -> Host:
    return host_for(Embedder().app, encryption)


@pytest.fixture
async def client(host: Host, connection: Connection) -> httpx.AsyncClient:
    connections = Transaction(connection).connections
    graph = graph_over(host, connections, Scripted(replies=[]), [])
    return await signed_in(application(host, connections, graph))


async def test_a_page_takes_the_act_and_its_screen_reaches_the_call(
    client: httpx.AsyncClient, host: Host
) -> None:
    sending = asyncio.create_task(host.desktop.send(USER, MouseCall(action="click", x=5, y=6)))
    await asyncio.sleep(0)
    act = (await client.get("/desktop/acts")).json()
    assert act["call"] == {"action": "click", "x": 5, "y": 6, "scroll_y": None}
    answered = await client.post(f"/desktop/acts/{act['id']}", json=SCREEN)
    assert answered.status_code == 200
    assert (await sending).model_dump() == SCREEN
    late = await client.post(f"/desktop/acts/{act['id']}", json=SCREEN)
    assert (late.status_code, late.json()["refusal"]) == (409, "not_live")


async def test_the_desktop_is_behind_sign_in(client: httpx.AsyncClient) -> None:
    client.cookies.clear()
    assert (await client.get("/desktop/acts")).status_code == 401
