"""The computer use tools: each answers what its act left; see and close keep to theirs."""

import asyncio

import pytest

from tests.conftest import Connection
from tests.world.fakes import USER, Embedder, host_for
from vasishta.agent.tools.computer_use import close, gather, keyboard, mouse, opens, see
from vasishta.computer_use.call import (
    CloseCall,
    GatherCall,
    Gathered,
    KeyboardCall,
    MouseCall,
    OpenCall,
    Screen,
    SeeCall,
    Shown,
)
from vasishta.computer_use.desktop import Sent
from vasishta.computer_use.window import Window
from vasishta.host import Host
from vasishta.world.apps.registry import HANDS_OFF
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.encryption import Encryption

SCREEN = Screen(landed="Title", window="Calendar", text="", controls=[])
PLAN = Shown(
    id="a1f3c0e2d9b4",
    app="Documents",
    shows="file#/files/plan.docx",
    title="plan.docx",
    state="open",
    opened_by="agent",
)


async def answered(host: Host, page: Sent, screen: Screen = SCREEN) -> None:
    act = await page.get()
    assert act is not None
    host.desktop.answer(USER, act.id, screen)


async def test_each_answers_the_screen_after_its_act(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    page = host.desktop.connect(USER)
    await Window.kept(connection, USER, [PLAN])
    look = MouseCall(window=PLAN.id, action="move", x=0, y=0)
    sending = mouse.mouse(host, connection, USER, look)
    seen, _ = await asyncio.gather(sending, answered(host, page))
    assert seen == SCREEN
    words = KeyboardCall(window=PLAN.id, text="Team lunch")
    typed = keyboard.keyboard(host, connection, USER, words)
    seen, _ = await asyncio.gather(typed, answered(host, page))
    assert seen == SCREEN


async def test_an_act_in_a_window_that_is_not_open_refuses_and_reaches_no_page(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    page = host.desktop.connect(USER)
    click = MouseCall(window=PLAN.id, action="click", x=0, y=0)
    with pytest.raises(Refused):
        await mouse.mouse(host, connection, USER, click)
    with pytest.raises(Refused):
        await keyboard.keyboard(host, connection, USER, KeyboardCall(window=PLAN.id, text="hi"))
    assert page.empty()


async def test_an_app_on_the_hands_off_list_is_looked_at_and_never_worked(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    page = host.desktop.connect(USER)
    click = MouseCall(window=PLAN.id, action="click", x=0, y=0)
    for name in HANDS_OFF:
        await Window.kept(connection, USER, [PLAN.model_copy(update={"app": name})])
        with pytest.raises(Refused) as told:
            await mouse.mouse(host, connection, USER, click)
        assert name in told.value.message
        with pytest.raises(Refused):
            await keyboard.keyboard(host, connection, USER, KeyboardCall(window=PLAN.id, text="y"))
        assert page.empty()
        scroll = MouseCall(window=PLAN.id, action="scroll", x=0, y=0, scroll_y=9)
        sending = mouse.mouse(host, connection, USER, scroll)
        seen, _ = await asyncio.gather(sending, answered(host, page))
        assert seen == SCREEN


async def test_an_act_in_a_minimised_window_refuses_and_reaches_no_page(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    page = host.desktop.connect(USER)
    hidden = PLAN.model_copy(update={"state": "minimised"})
    await Window.kept(connection, USER, [hidden])
    click = MouseCall(window=hidden.id, action="click", x=0, y=0)
    with pytest.raises(Refused) as told:
        await mouse.mouse(host, connection, USER, click)
    assert "open it by its id" in told.value.message
    with pytest.raises(Refused):
        await keyboard.keyboard(host, connection, USER, KeyboardCall(window=hidden.id, text="y"))
    assert page.empty()


def test_a_move_and_a_scroll_only_look_and_every_other_act_does_not() -> None:
    for call in (
        MouseCall(window=PLAN.id, action="move", x=0, y=0),
        MouseCall(window=PLAN.id, action="scroll", x=0, y=0, scroll_y=9),
    ):
        assert mouse.looks(call)
    for action in ("click", "double_click", "right_click"):
        call = MouseCall.model_validate({"window": PLAN.id, "action": action, "x": 0, "y": 0})
        assert not mouse.looks(call)
    assert not keyboard.never(KeyboardCall(window=PLAN.id, keys=["Enter"]))


async def test_see_refuses_a_picture_it_cannot_have_and_close_refuses_the_users_window(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    page = host.desktop.connect(USER)
    users = PLAN.model_copy(update={"id": "c0e2d8159f71", "opened_by": "user"})
    hidden = PLAN.model_copy(update={"id": "d9b4a1f3c0e2", "state": "minimised"})
    await Window.kept(connection, USER, [PLAN, users, hidden])
    with pytest.raises(Refused) as told:
        await see.see(host, connection, USER, SeeCall(window=hidden.id, image=True))
    assert "minimised" in told.value.message
    pictureless = see.see(host, connection, USER, SeeCall(window=PLAN.id, image=True))
    with pytest.raises(Refused) as told:
        await asyncio.gather(pictureless, answered(host, page))
    assert "desktop app" in told.value.message
    words = see.see(host, connection, USER, SeeCall(window="window#a1f3c0e2d9b4"))
    seen, _ = await asyncio.gather(words, answered(host, page))
    assert seen == SCREEN
    with pytest.raises(Refused) as told:
        await close.close(host, connection, USER, CloseCall(window=users.id))
    assert told.value.refusal == Refusal.NOT_ALLOWED
    shut = close.close(host, connection, USER, CloseCall(window=PLAN.id))
    seen, _ = await asyncio.gather(shut, answered(host, page))
    assert seen == SCREEN


def test_open_asks_the_user_first_only_for_an_app() -> None:
    assert opens.apps(OpenCall(pointer="app#raga"))
    assert not opens.apps(OpenCall(pointer="file#/files/plan.md"))
    assert not opens.apps(OpenCall(pointer="window#a1f3c0e2d9b4"))


async def test_gather_answers_the_names_found_and_refuses_a_desktop_in_another_theme(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    page = host.desktop.connect(USER)
    call = GatherCall(pointers=["chat#a1f3c0e2d9b4", "file#/files/plan.docx"])
    found = SCREEN.model_copy(update={"landed": "", "text": "Close September\nplan.docx"})
    bringing = gather.gather(host, connection, USER, call)
    gathered, _ = await asyncio.gather(bringing, answered(host, page, found))
    assert gathered == Gathered(found=["Close September", "plan.docx"])
    elsewhere = SCREEN.model_copy(update={"landed": None})
    bringing = gather.gather(host, connection, USER, call)
    with pytest.raises(Refused) as told:
        await asyncio.gather(bringing, answered(host, page, elsewhere))
    assert "Earth" in told.value.message
