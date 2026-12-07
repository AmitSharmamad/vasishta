"""Mouse and keyboard answer the screen their act left; a look never asks, the rest always do."""

import asyncio

from tests.conftest import Connection
from tests.world.fakes import USER, Embedder, host_for
from vasishta.agent.tools.computer_use import keyboard, mouse
from vasishta.computer_use.call import KeyboardCall, MouseCall, Screen
from vasishta.host import Host
from vasishta.world.security.encryption import Encryption

SCREEN = Screen(landed="Title", window="Calendar", text="", controls=[])


async def answered(host: Host) -> None:
    act = await host.desktop.listen(USER)
    assert act is not None
    host.desktop.answer(USER, act.id, SCREEN)


async def test_each_answers_the_screen_after_its_act(
    encryption: Encryption, connection: Connection
) -> None:
    host = host_for(Embedder().app, encryption)
    look = MouseCall(action="move", x=0, y=0)
    seen, _ = await asyncio.gather(mouse.mouse(host, connection, USER, look), answered(host))
    assert seen == SCREEN
    typed = keyboard.keyboard(host, connection, USER, KeyboardCall(text="Team lunch"))
    seen, _ = await asyncio.gather(typed, answered(host))
    assert seen == SCREEN


def test_a_move_and_a_scroll_only_look_and_every_other_act_asks_first() -> None:
    for call in (
        MouseCall(action="move", x=0, y=0),
        MouseCall(action="scroll", x=0, y=0, scroll_y=9),
    ):
        assert mouse.looks(call)
        assert not mouse.clicks(call)
    for action in ("click", "double_click", "right_click"):
        call = MouseCall.model_validate({"action": action, "x": 0, "y": 0})
        assert mouse.clicks(call)
        assert not mouse.looks(call)
    assert keyboard.always(KeyboardCall(keys=["Enter"]))
    assert not keyboard.never(KeyboardCall(keys=["Enter"]))
