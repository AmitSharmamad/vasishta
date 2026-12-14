"""The windows table follows the page's list: rows written, others removed, the front one first."""

import pytest

from tests.conftest import Connection
from tests.world.fakes import OTHER, USER
from vasishta.computer_use.call import Shown
from vasishta.computer_use.window import Window
from vasishta.world.core.refusals import Refused

PLAN = Shown(
    id="a1f3c0e2d9b4",
    app="Documents",
    shows="file#/files/plan.docx",
    title="Q3 plan.docx",
    state="open",
    opened_by="agent",
)
SONG = Shown(
    id="c0e2d8159f71",
    app="Raga",
    shows="file#/files/song.mid",
    title="song.mid",
    state="front",
    opened_by="user",
)


async def test_the_rows_follow_the_list_with_the_front_window_first(connection: Connection) -> None:
    await Window.kept(connection, USER, [PLAN, SONG])
    await Window.kept(connection, OTHER, [PLAN])
    assert [one.id for one in await Window.listed(connection, USER)] == [SONG.id, PLAN.id]
    moved = PLAN.model_copy(update={"state": "minimised", "title": "Q3 plan v2.docx"})
    await Window.kept(connection, USER, [moved])
    (only,) = await Window.listed(connection, USER)
    assert (only.state, only.title, only.opened_by) == ("minimised", "Q3 plan v2.docx", "agent")
    assert len(await Window.listed(connection, OTHER)) == 1


async def test_a_window_is_found_by_its_id_and_a_closed_one_refuses(connection: Connection) -> None:
    await Window.kept(connection, USER, [PLAN])
    found = await Window.get(connection, USER, PLAN.id)
    assert found.model_dump(mode="json")["id"] == "window#a1f3c0e2d9b4"
    await Window.kept(connection, USER, [])
    with pytest.raises(Refused) as told:
        await Window.get(connection, USER, PLAN.id)
    assert "ps lists the windows" in told.value.message
