"""An act reaches the one page that listens, its screen comes back, and a late act never lands."""

import asyncio

import pytest

from tests.world.fakes import OTHER, USER
from vasishta.computer_use.call import Act, KeyboardCall, MouseCall, Screen
from vasishta.computer_use.desktop import Desktop
from vasishta.world.core.refusals import Refusal, Refused

CLICK = MouseCall(action="click", x=10, y=20)
TYPE = KeyboardCall(text="hi")
SCREEN = Screen(landed="Save", window="Calendar", text="Team lunch", controls=[])


async def taken(desktop: Desktop) -> Act:
    act = await desktop.listen(USER)
    assert act is not None
    return act


async def test_an_act_reaches_a_page_that_listens_before_it_or_after_it() -> None:
    desktop = Desktop()
    listening = asyncio.create_task(taken(desktop))
    await asyncio.sleep(0)
    sending = asyncio.create_task(desktop.send(USER, CLICK))
    act = await listening
    assert act.call == CLICK
    desktop.answer(USER, act.id, SCREEN)
    assert await sending == SCREEN
    sending = asyncio.create_task(desktop.send(USER, TYPE))
    await asyncio.sleep(0)
    act = await taken(desktop)
    assert act.call == TYPE
    desktop.answer(USER, act.id, SCREEN)
    assert await sending == SCREEN


async def test_two_acts_go_one_after_the_other() -> None:
    desktop = Desktop()
    first = asyncio.create_task(desktop.send(USER, CLICK))
    second = asyncio.create_task(desktop.send(USER, TYPE))
    await asyncio.sleep(0)
    act = await taken(desktop)
    assert act.call == CLICK
    listening = asyncio.create_task(taken(desktop))
    await asyncio.sleep(0)
    assert not listening.done()
    desktop.answer(USER, act.id, SCREEN)
    await first
    act = await listening
    assert act.call == TYPE
    desktop.answer(USER, act.id, SCREEN)
    await second


async def test_the_page_that_asked_last_listens_and_the_one_before_is_told() -> None:
    desktop = Desktop()
    before = asyncio.create_task(taken(desktop))
    await asyncio.sleep(0)
    after = asyncio.create_task(taken(desktop))
    with pytest.raises(Refused) as told:
        await before
    assert told.value.refusal == Refusal.NOT_LIVE
    sending = asyncio.create_task(desktop.send(USER, CLICK))
    desktop.answer(USER, (await after).id, SCREEN)
    await sending


async def test_a_call_that_is_stopped_takes_its_act_back() -> None:
    desktop = Desktop()
    sending = asyncio.create_task(desktop.send(USER, CLICK))
    await asyncio.sleep(0)
    assert USER in desktop.untaken
    sending.cancel()
    with pytest.raises(asyncio.CancelledError):
        await sending
    assert desktop.untaken == {}
    assert desktop.screens == {}


async def test_with_no_desktop_open_the_act_is_refused_and_a_page_hears_nothing() -> None:
    desktop = Desktop()
    sending = asyncio.create_task(desktop.send(USER, CLICK))
    assert await desktop.listen(OTHER) is None
    with pytest.raises(Refused) as told:
        await sending
    assert told.value.refusal == Refusal.UNREACHABLE
    assert desktop.untaken == {}


async def test_another_users_screen_or_a_late_one_is_refused() -> None:
    desktop = Desktop()
    sending = asyncio.create_task(desktop.send(USER, CLICK))
    await asyncio.sleep(0)
    act = await taken(desktop)
    with pytest.raises(Refused):
        desktop.answer(OTHER, act.id, SCREEN)
    desktop.answer(USER, act.id, SCREEN)
    await sending
    with pytest.raises(Refused):
        desktop.answer(USER, act.id, SCREEN)
