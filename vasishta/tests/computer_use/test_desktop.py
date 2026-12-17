"""An act reaches the page connected last, its screen comes back, and a late screen is refused."""

import asyncio

import pytest

from tests.world.fakes import OTHER, USER
from vasishta.computer_use.call import KeyboardCall, MouseCall, Screen
from vasishta.computer_use.desktop import Desktop
from vasishta.world.core.refusals import Refusal, Refused

CLICK = MouseCall(window="window#a1f3c0e2d9b4", action="click", x=10, y=20)
TYPE = KeyboardCall(window="window#a1f3c0e2d9b4", text="hi")
SCREEN = Screen(landed="Save", window="Calendar", text="Team lunch", controls=[])


async def test_an_act_reaches_the_page_and_its_screen_reaches_the_call() -> None:
    desktop = Desktop()
    page = desktop.connect(USER)
    sending = asyncio.create_task(desktop.send(USER, "mouse", CLICK))
    act = await page.get()
    assert act is not None
    assert (act.tool, act.call) == ("mouse", CLICK)
    desktop.answer(USER, act.id, SCREEN)
    assert await sending == SCREEN
    assert desktop.screens == {}


async def test_two_acts_go_one_after_the_other() -> None:
    desktop = Desktop()
    page = desktop.connect(USER)
    first = asyncio.create_task(desktop.send(USER, "mouse", CLICK))
    second = asyncio.create_task(desktop.send(USER, "keyboard", TYPE))
    act = await page.get()
    assert act is not None
    await asyncio.sleep(0)
    assert page.empty()
    desktop.answer(USER, act.id, SCREEN)
    await first
    act = await page.get()
    assert act is not None
    assert act.call == TYPE
    desktop.answer(USER, act.id, SCREEN)
    await second


async def test_a_page_that_connects_lets_the_one_before_go() -> None:
    desktop = Desktop()
    before = desktop.connect(USER)
    after = desktop.connect(USER)
    assert await before.get() is None
    assert not desktop.gone(USER, before)
    sending = asyncio.create_task(desktop.send(USER, "mouse", CLICK))
    act = await after.get()
    assert act is not None
    desktop.answer(USER, act.id, SCREEN)
    await sending
    assert desktop.gone(USER, after)
    assert desktop.pages == {}


async def test_with_no_desktop_open_an_act_is_refused_at_once() -> None:
    desktop = Desktop()
    desktop.connect(OTHER)
    with pytest.raises(Refused) as told:
        await desktop.send(USER, "mouse", CLICK)
    assert told.value.refusal == Refusal.UNREACHABLE


async def test_another_users_screen_or_a_late_one_is_refused() -> None:
    desktop = Desktop()
    page = desktop.connect(USER)
    sending = asyncio.create_task(desktop.send(USER, "mouse", CLICK))
    act = await page.get()
    assert act is not None
    with pytest.raises(Refused):
        desktop.answer(OTHER, act.id, SCREEN)
    desktop.answer(USER, act.id, SCREEN)
    await sending
    with pytest.raises(Refused):
        desktop.answer(USER, act.id, SCREEN)
