"""The wire: one connection, the statement sent once in a worker, its rows read until they end."""

import asyncio
import ssl
import time
from contextlib import closing, suppress
from dataclasses import dataclass, field, replace
from threading import Event
from typing import Literal

import pymysql
from pydantic import BaseModel
from pymysql.connections import Connection
from pymysql.cursors import SSCursor

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.mysql.call import MysqlCall
from vasishta.world.databases.mysql.checks import Address
from vasishta.world.security.api.calling import LOOPBACK

Ended = Literal["closed", "deadline", "cap", "dropped"]
Values = list[bytes | None]
type Wire = Connection[SSCursor]

#: What a row and each value in it take on the wire beside their bytes, so that rows of nothing
#: reach the cap too.
ROW_BYTES = 4
VALUE_BYTES = 1
#: The number MySQL knows this connection by, to stop its statement from another.
NUMBER = "SELECT CONNECTION_ID()"
#: What stops one statement of another connection and leaves that connection open.
KILL = "KILL QUERY %s"
#: The driver's own codes: the connection failed, not the statement.
CLIENT_CODES = range(2000, 3000)
#: Why the rest of an answer did not come.
CUT = {
    "deadline": "no answer within the call's deadline",
    "dropped": "the connection was lost before the answer",
}
#: What is known of a call whose answer never came.
UNSURE = "it may or may not have been carried out"


class Failure(BaseModel):
    """What MySQL said went wrong, in its own words."""

    model_config = {"frozen": True}

    code: int
    #: The SQLSTATE, five characters.
    state: str
    message: str


@dataclass(frozen=True)
class Sent:
    #: Each column's name and type; none when the statement answers with no table.
    columns: list[tuple[str, int]] | None = None
    rows: list[Values] = field(default_factory=list)
    #: The rows answered, or for a change those it touched.
    rowcount: int | None = None
    elapsed_ms: int = 0
    error: Failure | None = None
    ended: Ended = "closed"


def coded(error: pymysql.Error) -> int:
    first = error.args[0] if error.args else 0
    return first if isinstance(first, int) else 0


def secured(host: str) -> ssl.SSLContext | None:
    """Off this machine the wire is encrypted and its certificate checked, as https is.

    On this machine the driver's own way stands: encrypted where the server offers it.
    """
    return None if host in LOOPBACK else ssl.create_default_context()


def asked(wire: Wire, statement: str) -> list[Values]:
    cursor = wire.cursor()
    cursor.execute(statement)
    return [list(row) for row in cursor.fetchall()]


def connected(address: Address, connect_s: float, wait_s: float) -> Wire:
    """The driver's errors are dropped: they repeat the user and the host.

    No read or write waits past `wait_s`; the password goes as UTF-8 bytes, as the server keeps it.
    """
    try:
        return pymysql.connect(
            host=address.host,
            port=address.port,
            user=address.user,
            password=address.password.get_secret_value().encode(),
            database=address.database,
            connect_timeout=connect_s,
            read_timeout=wait_s,
            write_timeout=wait_s,
            ssl=secured(address.host),
            autocommit=True,
            charset="utf8mb4",
            use_unicode=False,
            cursorclass=SSCursor,
        )
    except pymysql.Error as error:
        if coded(error) in CLIENT_CODES:
            message = (
                "no connection to the database: nothing answers at that host and port, or off "
                "this machine it cannot encrypt with a certificate that checks"
            )
            raise Refused(Refusal.UNREACHABLE, message) from None
        message = "the database refused the sign-in: check the user, password and database"
        raise Refused(Refusal.CREDENTIAL_REJECTED, message) from None


def opened(address: Address, timeouts: Timeouts) -> tuple[Wire, int]:
    """A connection of this call's own, and the number MySQL knows it by.

    Nothing comes back converted, so each value is read by its column's type.
    """
    # The deadline, then the wait for the stop: no read outlasts the call's whole time.
    wire = connected(address, timeouts.connect_s, timeouts.total_s + timeouts.connect_s)
    wire.decoders = {}
    try:
        number = asked(wire, NUMBER)[0][0]
    except pymysql.Error:
        wire.close()
        raise Refused(Refusal.UNREACHABLE, CUT["dropped"]) from None
    return wire, int(number or b"0")


def killed(address: Address, process: int, connect_s: float) -> None:
    """The running statement stopped from a second connection; where that fails, it runs on."""
    with (
        suppress(Refused, pymysql.Error),
        closing(connected(address, connect_s, connect_s)) as wire,
    ):
        wire.cursor().execute(KILL, (process,))


def named(cursor: SSCursor) -> list[tuple[str, int]] | None:
    if cursor.description is None:
        return None
    return [(one[0], one[1]) for one in cursor.description]


def cut(columns: list[tuple[str, int]] | None, rows: list[Values], ended: Ended) -> Sent:
    """The rows that came before the answer was cut off; with none, all that is known is why."""
    if not rows:
        raise Refused(Refusal.UNREACHABLE, f"{CUT[ended]}; {UNSURE}")
    return Sent(columns, rows, ended=ended)


def failed(
    error: pymysql.Error, columns: list[tuple[str, int]] | None, rows: list[Values], stop: Event
) -> Sent:
    """What an error means: ours at the deadline, the wire's, or the database's own answer."""
    if stop.is_set():
        return cut(columns, rows, "deadline")
    if isinstance(error, pymysql.InterfaceError) or coded(error) in CLIENT_CODES:
        return cut(columns, rows, "dropped")
    failure = Failure(code=coded(error), state=error.sqlstate or "", message=str(error.args[-1]))
    return Sent(error=failure)


def taken(cursor: SSCursor, cap: int, stop: Event) -> Sent:
    """The rows kept up to the cap, while the statement runs to its end; all of them are counted."""
    columns = named(cursor)
    rows: list[Values] = []
    got = count = 0
    ended: Ended = "closed"
    try:
        while not stop.is_set() and (row := cursor.fetchone()) is not None:
            count += 1
            if got < cap:
                rows.append(list(row))
                got += ROW_BYTES + sum(VALUE_BYTES + len(one or b"") for one in row)
            else:
                ended = "cap"
    except pymysql.Error as error:
        return failed(error, columns, rows, stop)
    if stop.is_set():
        return cut(columns, rows, "deadline")
    return Sent(columns, rows, count if columns else cursor.rowcount, ended=ended)


def rest(cursor: SSCursor, sent: Sent, cap: int, stop: Event) -> Sent:
    """The answers after the first, each read to its end, as a procedure gives them.

    The rows are those of the first that has columns; a later error or cut is the call's.
    """
    while sent.error is None and sent.ended not in CUT:
        try:
            more = cursor.nextset()
        except pymysql.Error as error:
            later = failed(error, sent.columns, sent.rows, stop)
            return replace(sent, error=later.error, ended=later.ended)
        if not more:
            break
        later = taken(cursor, cap, stop)
        if sent.columns is None:
            sent = later
        else:
            ended = later.ended if later.ended in CUT else sent.ended
            sent = replace(sent, error=later.error, ended=ended)
    return sent


def run(wire: Wire, call: MysqlCall, cap: int, stop: Event) -> Sent:
    """In the worker: the statement from its start to its last row; the connection closed after.

    What is left of an answer cut short is read off first, so nothing of the call outlives it.
    """
    with closing(wire):
        cursor = wire.cursor()
        try:
            try:
                statement = cursor.mogrify(call.statement, call.params or None)
            except (pymysql.ProgrammingError, ValueError) as error:
                message = f"the values do not fit the statement: {error.args[-1]}"
                raise Refused(Refusal.MALFORMED_CALL, message) from error
            try:
                cursor.execute(statement)
            except UnicodeEncodeError as error:
                message = f"the statement or a value is not text MySQL can take: {error.reason}"
                raise Refused(Refusal.MALFORMED_CALL, message) from error
            except pymysql.Error as error:
                return failed(error, None, [], stop)
            return rest(cursor, taken(cursor, cap, stop), cap, stop)
        finally:
            with suppress(pymysql.Error):
                cursor.close()


async def send(address: Address, call: MysqlCall, timeouts: Timeouts, cap: int) -> Sent:
    """The statement goes once; at the deadline a second connection tells MySQL to stop it."""
    started = time.perf_counter()
    wire, process = await asyncio.to_thread(opened, address, timeouts)
    stop = Event()
    work = asyncio.create_task(asyncio.to_thread(run, wire, call, cap, stop))
    try:
        done, _ = await asyncio.wait({work}, timeout=timeouts.total_s)
        if not done:
            stop.set()
            await asyncio.to_thread(killed, address, process, timeouts.connect_s)
            done, _ = await asyncio.wait({work}, timeout=timeouts.connect_s)
        if not done:
            raise Refused(Refusal.UNREACHABLE, f"{CUT['deadline']}; {UNSURE}")
        sent = work.result()
    finally:
        stop.set()
        work.cancel()
    return replace(sent, elapsed_ms=round((time.perf_counter() - started) * 1000))
