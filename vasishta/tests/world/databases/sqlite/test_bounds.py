"""What bounds a SQLite call, on real files: the one file, the cap, the deadline, the locks."""

import asyncio
import shutil
import sqlite3
import time
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path

import pytest

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.sqlite.call import SqliteCall
from vasishta.world.databases.sqlite.send import Sent, send

CAP = 20_000
COUNT = "WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c LIMIT {}) SELECT x FROM c"
ENDLESS = COUNT.format(-1)
#: One step that takes a second or more, with nowhere in it that SQLite could be stopped.
DEAF = "SELECT instr(zeroblob(400000), CAST(zeroblob(200000) || x'01' AS BLOB))"


@pytest.fixture
def path(folder: Path) -> Path:
    made = folder / "notes.db"
    with closing(sqlite3.connect(made, autocommit=True)) as wire:
        wire.execute("CREATE TABLE notes (id INTEGER PRIMARY KEY, raw)")
        wire.execute("INSERT INTO notes VALUES (1, 'a')")
    return made


@pytest.fixture
def writer(path: Path) -> Iterator[sqlite3.Connection]:
    """Another program with the database open."""
    with closing(sqlite3.connect(path, autocommit=True)) as wire:
        yield wire


def held(path: Path) -> bytes:
    return path.read_bytes()


async def ran(path: Path, statement: str, **timeouts: float) -> Sent:
    asked = SqliteCall(service="notes", statement=statement)
    return await send(asked, path, Timeouts.model_validate(timeouts), CAP)


async def code(path: Path, statement: str, **timeouts: float) -> str:
    sent = await ran(path, statement, **timeouts)
    assert sent.error is not None, statement
    assert str(path.parent) not in sent.error.message
    return sent.error.code


async def count(path: Path) -> object:
    return (await ran(path, "SELECT count(*) FROM notes")).rows[0][0]


async def settled() -> None:
    """Until every worker has ended; none may start after."""
    async with asyncio.timeout(5):
        await asyncio.get_running_loop().shutdown_default_executor()


async def test_no_statement_opens_another_file(path: Path) -> None:
    other = path.parent / "other.db"
    for statement in (
        f"ATTACH '{other}' AS other",
        f"VACUUM INTO '{other}'",
        f"SELECT load_extension('{other}')",
    ):
        assert await code(path, statement) == "SQLITE_ERROR"
    assert [one.name for one in path.parent.iterdir()] == ["notes.db"]


async def test_rows_are_kept_up_to_the_cap_and_a_result_that_just_fits_is_whole(path: Path) -> None:
    cut = await ran(path, COUNT.format(5000))
    assert cut.ended == "cap"
    assert cut.rows == [(number + 1,) for number in range(len(cut.rows))]
    assert 0 < len(cut.rows) < 5000
    whole = await ran(path, COUNT.format(len(cut.rows)))
    assert (whole.ended, whole.rows) == ("closed", cut.rows)


async def test_a_step_that_cannot_be_stopped_is_not_waited_for(path: Path) -> None:
    started = time.perf_counter()
    with pytest.raises(Refused) as refused:
        await ran(path, DEAF, total_s=0.1, connect_s=0.1)
    assert time.perf_counter() - started < 1
    assert refused.value.refusal is Refusal.UNREACHABLE
    assert refused.value.message.endswith("it may or may not have been carried out")


async def test_a_change_is_made_whole_past_the_cap(path: Path) -> None:
    many = f"INSERT INTO notes SELECT x + 1, 'b' FROM ({COUNT.format(5000)}) RETURNING id"
    made = await ran(path, many)
    assert (made.ended, made.rowcount) == ("cap", 5000)
    assert 0 < len(made.rows) < 5000
    assert await count(path) == 5001
    wide = await ran(path, f"UPDATE notes SET raw = zeroblob({CAP * 2}) WHERE id = 1")
    again = await ran(path, "UPDATE notes SET id = 0 WHERE id = 1")
    assert (wide.rowcount, again.rowcount) == (1, 1)


async def test_a_statement_still_running_at_the_deadline_is_stopped_and_a_change_undone(
    path: Path,
) -> None:
    waits = f"SELECT count(*) FROM ({ENDLESS})"
    read = await ran(path, waits, total_s=0.2)
    assert read.error is not None
    assert read.error.code == "SQLITE_INTERRUPT"
    for statement in (
        f"INSERT INTO notes SELECT x + 1, 'b' FROM ({ENDLESS})",
        f"INSERT OR FAIL INTO notes SELECT x + 1, 'b' FROM ({ENDLESS}) RETURNING id",
    ):
        change = await ran(path, statement, total_s=0.2)
        assert change.error is not None
        assert change.error.code == "SQLITE_INTERRUPT"
        assert await count(path) == 1


async def test_rows_that_came_before_the_deadline_are_kept(path: Path) -> None:
    sent = await ran(path, ENDLESS, total_s=0.2)
    assert (sent.ended, sent.columns, sent.error) == ("deadline", ["x"], None)
    assert sent.rows[:2] == [(1,), (2,)]


async def test_a_cancelled_call_ends_its_worker_and_lets_the_file_go(path: Path) -> None:
    endless = f"INSERT INTO notes SELECT x + 1, 'b' FROM ({ENDLESS})"
    work = asyncio.create_task(ran(path, endless))
    journal = path.with_name("notes.db-journal")
    await asyncio.sleep(0.3)
    assert held(journal)
    work.cancel()
    with pytest.raises(asyncio.CancelledError):
        await work
    await settled()
    assert [one.name for one in path.parent.iterdir()] == ["notes.db"]
    with closing(sqlite3.connect(path, autocommit=True, timeout=0)) as wire:
        wire.execute("BEGIN EXCLUSIVE")
        assert wire.execute("SELECT count(*) FROM notes").fetchall() == [(1,)]


async def test_a_locked_database_is_waited_for_then_said(
    path: Path, writer: sqlite3.Connection
) -> None:
    writer.execute("BEGIN EXCLUSIVE")
    started = time.perf_counter()
    assert await code(path, "SELECT * FROM notes", connect_s=0.3) == "SQLITE_BUSY"
    assert time.perf_counter() - started >= 0.2
    waiting = asyncio.create_task(ran(path, "DELETE FROM notes", connect_s=5))
    await asyncio.sleep(0.2)
    writer.execute("COMMIT")
    assert (await waiting).rowcount == 1


async def test_a_database_in_wal_mode_is_read_with_its_side_files_and_without(
    path: Path, writer: sqlite3.Connection
) -> None:
    writer.execute("PRAGMA journal_mode = wal")
    writer.execute("INSERT INTO notes VALUES (2, 'b')")
    assert await count(path) == 2
    left = path.with_name("left.db")
    shutil.copy(path, left)
    shutil.copy(f"{path}-wal", f"{left}-wal")
    assert await count(left) == 2
    writer.close()
    assert {one.name for one in path.parent.glob("notes*")} == {"notes.db"}
    assert await count(path) == 2
    assert (await ran(path, "DELETE FROM notes")).rowcount == 2
