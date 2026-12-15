"""The computer use tools: each answers what its act left; see and close keep to theirs."""

import asyncio

import pytest

from tests.conftest import Connection
from tests.world.fakes import USER, Embedder, host_for
from vasishta.agent.tools.computer_use import close, keyboard, mouse, opens, see
from vasishta.computer_use.call import (
    CloseCall,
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
    look = MouseCall(action="move", x=0, y=0)
    sending = mouse.mouse(host, connection, USER, look)
    seen, _ = await asyncio.gather(sending, answered(host, page))
    assert seen == SCREEN
    typed = keyboard.keyboard(host, connection, USER, KeyboardCall(text="Team lunch"))
    seen, _ = await asyncio.gather(typed, answered(host, page))
    assert seen == SCREEN


def test_a_move_and_a_scroll_only_look_and_every_other_act_does_not() -> None:
    for call in (
        MouseCall(action="move", x=0, y=0),
        MouseCall(action="scroll", x=0, y=0, scroll_y=9),
    ):
        assert mouse.looks(call)
    for action in ("click", "double_click", "right_click"):
        call = MouseCall.model_validate({"action": action, "x": 0, "y": 0})
        assert not mouse.looks(call)
    assert not keyboard.never(KeyboardCall(keys=["Enter"]))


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
