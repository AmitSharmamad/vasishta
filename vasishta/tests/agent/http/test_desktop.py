"""What the desktop page sends: its windows kept as rows, a screen handed to its call."""

import asyncio
import base64
from datetime import UTC, datetime
from pathlib import Path

from tests.conftest import Connection
from tests.world.fakes import ACCOUNT, USER, Embedder, Socket, Transaction, host_for
from vasishta.agent.http.desktop import ELSEWHERE, Desktops
from vasishta.agent.http.users import Me
from vasishta.computer_use.call import Act, Answer, Report, Screen, SeeCall, Shown
from vasishta.computer_use.window import Window
from vasishta.world.security.encryption import Encryption

ME = Me(
    id=USER,
    username=ACCOUNT["username"],
    name=ACCOUNT["name"],
    admin=True,
    expires_at=datetime.now(UTC),
)
SCREEN = Screen(landed=None, window="plan.docx", text="Q3 plan", controls=[], id="a1f3c0e2d9b4")
PLAN = Shown(
    id="a1f3c0e2d9b4",
    app="Documents",
    shows="file#/files/plan.docx",
    title="plan.docx",
    state="front",
    opened_by="user",
)


async def test_the_pages_list_becomes_the_rows(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    desktops = Desktops(host, Transaction(connection).connections)
    await desktops.heard(ME, Report(kind="windows", windows=[PLAN]))
    assert [one.title for one in await Window.listed(connection, USER)] == ["plan.docx"]
    await desktops.heard(ME, Report(kind="windows", windows=[]))
    assert await Window.listed(connection, USER) == []


async def test_a_screen_reaches_its_call_with_the_picture_kept_as_a_file(
    encryption: Encryption, connection: Connection, folder: Path
) -> None:
    host = host_for(Embedder().app, encryption, files=folder)
    desktops = Desktops(host, Transaction(connection).connections)
    page = host.desktop.connect(USER)
    sending = asyncio.create_task(
        host.desktop.send(USER, "see", SeeCall(window=PLAN.id, image=True))
    )
    act = await page.get()
    assert act is not None
    picture = base64.b64encode(b"\x89PNG picture").decode()
    await desktops.heard(ME, Answer(kind="screen", act=act.id, screen=SCREEN, picture=picture))
    seen = await sending
    assert seen.picture is not None
    assert (folder / seen.picture.removeprefix("/files/")).read_bytes() == b"\x89PNG picture"
    await desktops.heard(ME, Answer(kind="screen", act=act.id, screen=SCREEN))


async def test_an_act_goes_out_on_the_socket_and_the_windows_go_with_the_page(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    desktops = Desktops(host, Transaction(connection).connections)
    page = Socket()
    open_page = asyncio.create_task(desktops.connect(page.opened(), ME))
    assert (await page.told.get())["type"] == "websocket.accept"
    page.say(text=Report(kind="windows", windows=[PLAN]).model_dump_json())
    sending = asyncio.create_task(host.desktop.send(USER, "see", SeeCall(window=PLAN.id)))
    act = Act.model_validate_json(str((await page.told.get())["text"]))
    assert act.tool == "see"
    page.say(text=Answer(kind="screen", act=act.id, screen=SCREEN).model_dump_json())
    assert (await sending).text == SCREEN.text
    assert [one.id for one in await Window.listed(connection, USER)] == [PLAN.id]
    page.leave()
    await open_page
    assert await Window.listed(connection, USER) == []


async def test_a_page_is_let_go_when_another_connects_and_the_windows_stay(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    desktops = Desktops(host, Transaction(connection).connections)
    page = Socket()
    open_page = asyncio.create_task(desktops.connect(page.opened(), ME))
    assert (await page.told.get())["type"] == "websocket.accept"
    page.say(text=Report(kind="windows", windows=[PLAN]).model_dump_json())
    host.desktop.connect(USER)
    assert (await page.told.get())["code"] == ELSEWHERE
    page.leave()
    await open_page
    assert [one.id for one in await Window.listed(connection, USER)] == [PLAN.id]


async def test_an_act_for_a_page_that_has_gone_is_dropped(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    desktops = Desktops(host, Transaction(connection).connections)
    page = Socket()
    websocket = page.opened()
    await websocket.accept()
    page.gone = True
    sent = host.desktop.connect(USER)
    sent.put_nowait(Act(id="a1f3c0e2d9b4", tool="see", call=SeeCall(window=PLAN.id)))
    await desktops.sending(websocket, sent)
    assert sent.empty()
