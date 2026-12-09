"""The file: opened for one statement in a worker thread, run, and closed."""

import asyncio
import sqlite3
import sys
import time
from contextlib import closing
from dataclasses import dataclass, field
from pathlib import Path
from threading import Event
from typing import Literal

from pydantic import BaseModel

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.sqlite.call import SqliteCall

Ended = Literal["closed", "deadline", "cap"]
Value = int | float | str | bytes | None

#: How many of SQLite's own steps pass between two looks at whether to stop: under a millisecond.
STEPS = 1000
#: SQLite's own name for a statement that was told to stop.
STOPPED = "SQLITE_INTERRUPT"


class Failure(BaseModel):
    """What SQLite said was wrong, under its own name for it."""

    model_config = {"frozen": True}

    code: str
    message: str


@dataclass(frozen=True)
class Sent:
    elapsed_ms: int
    #: None when the statement answers with no table, as an INSERT without RETURNING.
    columns: list[str] | None = None
    rows: list[tuple[Value, ...]] = field(default_factory=list)
    #: None when SQLite gave no count: a read, or a change that opens with WITH.
    rowcount: int | None = None
    ended: Ended = "closed"
    error: Failure | None = None


def text(raw: bytes) -> str | bytes:
    """SQLite does not hold text to UTF-8; what is not stays the bytes it is."""
    try:
        return raw.decode()
    except UnicodeDecodeError:
        return raw


def present(path: Path) -> bool:
    try:
        return path.is_file()
    except OSError:
        return False


def opened(path: Path, wait_s: float) -> sqlite3.Connection:
    """The file as it is, never made; no other file can be attached to it."""
    message = "the stored path is not a file this server can open"
    if not present(path):
        raise Refused(Refusal.UNREACHABLE, message)
    address = f"{path.as_uri()}?mode=rw"
    try:
        wire = sqlite3.connect(address, timeout=wait_s, uri=True, autocommit=True)
    except sqlite3.OperationalError as error:
        raise Refused(Refusal.UNREACHABLE, message) from error
    wire.text_factory = text
    wire.setlimit(sqlite3.SQLITE_LIMIT_ATTACHED, 0)
    return wire


def taken(cursor: sqlite3.Cursor, cap: int) -> tuple[list[tuple[Value, ...]], Ended]:
    """The rows up to the cap, by the memory they take, while the statement runs to its end.

    One told to stop leaves the rows it had given; with none, SQLite's error is the answer.
    """
    rows: list[tuple[Value, ...]] = []
    got = 0
    ended: Ended = "closed"
    try:
        for row in cursor:
            if got < cap:
                rows.append(row)
                got += sys.getsizeof(row) + sum(sys.getsizeof(value) for value in row)
            else:
                ended = "cap"
    except sqlite3.OperationalError as error:
        if error.sqlite_errorname != STOPPED or not rows:
            raise
        ended = "deadline"
    return rows, ended


def run(call: SqliteCall, path: Path, timeouts: Timeouts, cap: int, stop: Event) -> Sent:
    """In the worker: the statement from its start to its last row, or until told to stop.

    The cursor is closed before the connection, which otherwise stays open behind it.
    """
    started = time.perf_counter()
    with closing(opened(path, timeouts.connect_s)) as wire:
        wire.set_progress_handler(stop.is_set, STEPS)
        try:
            with closing(wire.execute(call.statement, call.params)) as cursor:
                rows, ended = taken(cursor, cap)
                described = cursor.description
                return Sent(
                    elapsed_ms=round((time.perf_counter() - started) * 1000),
                    columns=None if described is None else [one[0] for one in described],
                    rows=rows,
                    rowcount=None if cursor.rowcount < 0 else cursor.rowcount,
                    ended=ended,
                )
        except (sqlite3.ProgrammingError, OverflowError, UnicodeError) as error:
            raise Refused(Refusal.MALFORMED_CALL, str(error)) from error
        except sqlite3.Error as error:
            elapsed_ms = round((time.perf_counter() - started) * 1000)
            return Sent(elapsed_ms, error=Failure(code=error.sqlite_errorname, message=str(error)))


async def send(call: SqliteCall, path: Path, timeouts: Timeouts, cap: int) -> Sent:
    """The worker's answer; at the deadline, or when the call is cancelled, it is told to stop.

    It stops between steps, so one long step, or a wait for a lock, gets connect_s more to end.
    """
    stop = Event()
    work = asyncio.create_task(asyncio.to_thread(run, call, path, timeouts, cap, stop))
    try:
        done, _ = await asyncio.wait({work}, timeout=timeouts.total_s)
        if not done:
            stop.set()
            done, _ = await asyncio.wait({work}, timeout=timeouts.connect_s)
        if not done:
            message = (
                "no answer within the call's deadline; it may or may not have been carried out"
            )
            raise Refused(Refusal.UNREACHABLE, message)
        return work.result()
    finally:
        stop.set()
        work.cancel()
