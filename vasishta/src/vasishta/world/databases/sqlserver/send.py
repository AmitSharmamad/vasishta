"""The wire: one connection in a worker, the statement sent once, its rows read until they end."""

import asyncio
import math
import sys
from contextlib import closing
from dataclasses import dataclass, field, replace
from datetime import date, time
from decimal import Decimal
from threading import Timer
from time import perf_counter
from typing import Literal

import mssql_python
from mssql_python import Cursor
from pydantic import BaseModel

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.sqlserver.call import SqlserverCall
from vasishta.world.databases.sqlserver.checks import Address

Ended = Literal["closed", "deadline", "cap", "dropped"]
Value = bool | int | float | str | bytes | Decimal | date | time | None
Rows = list[tuple[Value, ...]]

#: The driver's state for a statement it was told to stop.
CANCELLED = "HY008"
#: The class of states the driver gives when the connection itself was lost.
LOST = "08"
#: The number SQL Server answers a sign-in it refused with.
SIGN_IN_FAILED = 18456
#: Why the rest of an answer did not come.
CUT = {
    "deadline": "no answer within the call's deadline",
    "dropped": "the connection was lost before the answer",
}
#: What is known of a call whose answer never came.
UNSURE = "it may or may not have been carried out"


class Failure(BaseModel):
    """What SQL Server said went wrong, in its own words."""

    model_config = {"frozen": True}

    #: The server's error number, as 208 for a name it does not know.
    number: int
    #: The SQLSTATE, five characters.
    state: str
    message: str


@dataclass(frozen=True)
class Sent:
    elapsed_ms: int = 0
    #: None when the statement answers with no table, as an INSERT without OUTPUT.
    columns: list[str] | None = None
    rows: Rows = field(default_factory=list)
    #: None where SQL Server counts nothing, as for a read or CREATE TABLE.
    rowcount: int | None = None
    error: Failure | None = None
    ended: Ended = "closed"


def opened(address: Address, connect_s: float) -> mssql_python.Connection:
    """A connection of this call's own; the driver's errors are dropped: they repeat the sign-in."""
    string = address.string.get_secret_value()
    try:
        return mssql_python.connect(
            string, autocommit=True, timeout=math.ceil(connect_s), native_uuid=False
        )
    except mssql_python.Error as error:
        if error.native_error == SIGN_IN_FAILED:
            message = "the database refused the sign-in: check the user, password and database"
            raise Refused(Refusal.CREDENTIAL_REJECTED, message) from None
        message = (
            "no connection to the database: nothing answers at that host and port, it cannot "
            "encrypt, or it takes no one from here"
        )
        raise Refused(Refusal.UNREACHABLE, message) from None


def cut(error: mssql_python.Error, until: float) -> Ended | None:
    """Why an answer stopped coming, where it was the deadline or a lost connection.

    Past the deadline, an error the server did not number is the driver's cancel landing.
    """
    state = error.sqlstate or ""
    if state == CANCELLED or (error.native_error is None and perf_counter() >= until):
        return "deadline"
    return "dropped" if state.startswith(LOST) else None


def taken(cursor: Cursor, cap: int, until: float) -> tuple[Rows, Ended]:
    """The rows up to the cap, by the memory they take, while the statement runs to its end.

    One cut off leaves the rows it had given; with none, the error is the answer.
    """
    rows: Rows = []
    got = 0
    ended: Ended = "closed"
    try:
        for row in cursor:
            if perf_counter() >= until:
                return rows, "deadline"
            values = tuple(row)
            if got < cap:
                rows.append(values)
                got += sys.getsizeof(values) + sum(sys.getsizeof(value) for value in values)
            else:
                ended = "cap"
    except mssql_python.Error as error:
        stopped = cut(error, until)
        if stopped is None or not rows:
            raise
        ended = stopped
    return rows, ended


def failed(error: mssql_python.Error, sent: Sent, until: float) -> Sent:
    """What came before, with the server's own words; an error it did not give is the wire's."""
    stopped = cut(error, until)
    if stopped is not None and not sent.rows:
        raise Refused(Refusal.UNREACHABLE, f"{CUT[stopped]}; {UNSURE}") from None
    if stopped is not None:
        return replace(sent, ended=stopped)
    if error.native_error is None:
        raise Refused(Refusal.MALFORMED_CALL, error.driver_error) from None
    said = Failure(number=error.native_error, state=error.sqlstate or "", message=error.ddbc_error)
    return replace(sent, error=said)


def added(cursor: Cursor, sent: Sent, cap: int, until: float) -> Sent:
    """The batch so far with the cursor's result: its count, or its rows if none came before."""
    if cursor.description is None:
        return sent if cursor.rowcount < 0 else replace(sent, rowcount=cursor.rowcount)
    if sent.columns is not None:
        return sent
    columns = [one[0] for one in cursor.description]
    rows, ended = taken(cursor, cap, until)
    return replace(sent, columns=columns, rows=rows, ended=ended)


def collect(cursor: Cursor, call: SqlserverCall, cap: int, until: float) -> Sent:
    """Each result of the batch in turn: rows from the first that has columns, the last count.

    The first error ends the batch and comes back after what was read before it.
    """
    sent = Sent()
    try:
        cursor.execute(call.statement, *call.params)
        sent = added(cursor, sent, cap, until)
        while sent.ended not in CUT and cursor.nextset():
            sent = added(cursor, sent, cap, until)
    except (ValueError, TypeError, RuntimeError) as error:
        raise Refused(Refusal.MALFORMED_CALL, str(error)) from error
    except mssql_python.Error as error:
        return failed(error, sent, until)
    return sent


def run(call: SqlserverCall, address: Address, timeouts: Timeouts, cap: int) -> Sent:
    """In the worker: the statement from its start to its last row, or until the deadline.

    At the deadline the driver asks the server to cancel; the timer ends before the cursor closes.
    """
    started = perf_counter()
    with closing(opened(address, timeouts.connect_s)) as connection:
        cursor = connection.cursor()
        timer = Timer(timeouts.total_s, cursor.cancel)
        timer.start()
        until = perf_counter() + timeouts.total_s
        try:
            sent = collect(cursor, call, cap, until)
        finally:
            timer.cancel()
            timer.join()
            cursor.close()
    return replace(sent, elapsed_ms=round((perf_counter() - started) * 1000))


async def send(call: SqlserverCall, address: Address, timeouts: Timeouts, cap: int) -> Sent:
    """The worker's answer; it has the time to connect, to run, and to hear the cancel land."""
    work = asyncio.to_thread(run, call, address, timeouts, cap)
    try:
        return await asyncio.wait_for(work, timeouts.connect_s * 2 + timeouts.total_s)
    except TimeoutError:
        raise Refused(Refusal.UNREACHABLE, f"{CUT['deadline']}; {UNSURE}") from None
