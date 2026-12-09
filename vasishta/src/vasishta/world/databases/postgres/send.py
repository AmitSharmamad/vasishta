"""The wire: one connection, the statement sent once, its rows read until they end."""

import asyncio
import math
import time
from collections.abc import AsyncIterator
from dataclasses import dataclass, field, replace
from typing import Literal

import psycopg
from psycopg import AsyncConnection, generators
from psycopg.abc import ConnDict
from psycopg.conninfo import make_conninfo
from psycopg.errors import Diagnostic, error_from_result
from psycopg.pq import ExecStatus
from psycopg.pq.abc import PGresult
from psycopg.rows import TupleRow

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.postgres.checks import Prepared

Ended = Literal["closed", "deadline", "cap", "dropped"]
Values = list[bytes | None]

#: What a row and each value in it take on the wire beside their bytes, so that rows of nothing
#: reach the cap too.
ROW_BYTES = 7
VALUE_BYTES = 4
COPYING = frozenset({ExecStatus.COPY_IN, ExecStatus.COPY_OUT, ExecStatus.COPY_BOTH})
#: Why the rest of an answer did not come.
CUT = {
    "deadline": "no answer within the call's deadline",
    "dropped": "the connection was lost before the answer",
}
#: What is known of a call whose answer never came.
UNSURE = "it may or may not have been carried out"


@dataclass(frozen=True)
class Sent:
    #: Each column's name and type; none when the statement answers with no table.
    columns: list[tuple[str, int]] | None = None
    rows: list[Values] = field(default_factory=list)
    #: None where Postgres counts nothing, as for CREATE TABLE.
    rowcount: int | None = None
    elapsed_ms: int = 0
    error: Diagnostic | None = None
    ended: Ended = "closed"


async def opened(given: ConnDict, timeouts: Timeouts) -> AsyncConnection[TupleRow]:
    """A connection of this call's own; each host the string names has the time to connect.

    The driver's errors are dropped: they repeat the string's user, port and database.
    """
    whole = {**given, "connect_timeout": math.ceil(timeouts.connect_s)}
    try:
        return await AsyncConnection.connect(make_conninfo("", **whole), autocommit=True)
    except psycopg.errors.ConnectionTimeout:
        message = f"no connection within {timeouts.connect_s:g} s"
        raise Refused(Refusal.UNREACHABLE, message) from None
    except psycopg.Error as error:
        # The wire's code is not in the driver's error; that a password was asked for is.
        if error.pgconn is not None and error.pgconn.used_password:
            message = (
                "the database refused the sign-in: check the user, password and database, and "
                "that the user has a connection left"
            )
            raise Refused(Refusal.CREDENTIAL_REJECTED, message) from None
        message = (
            "no connection to the database: nothing answers at that host and port, it cannot "
            f"encrypt (sslmode is {given['sslmode']}), or it takes no one from here"
        )
        raise Refused(Refusal.UNREACHABLE, message) from None


def finished(result: PGresult, rows: list[Values], ended: Ended) -> Sent:
    """What the last word on the statement says; a failed one has no rows, whatever came before.

    An error with no code is not the database's: the driver lost the connection.
    """
    if result.status == ExecStatus.FATAL_ERROR:
        error = error_from_result(result)
        if error.sqlstate is None:
            raise error
        return Sent(error=error.diag)
    if result.status != ExecStatus.TUPLES_OK:
        return Sent(rowcount=result.command_tuples)
    return Sent(named(result), rows, result.command_tuples, ended=ended)


def named(result: PGresult) -> list[tuple[str, int]]:
    return [((result.fname(at) or b"").decode(), result.ftype(at)) for at in range(result.nfields)]


def cut(columns: list[tuple[str, int]], rows: list[Values], ended: Ended) -> Sent:
    """The rows that came before the answer was cut off; with none, all that is known is why."""
    if not rows:
        raise Refused(Refusal.UNREACHABLE, f"{CUT[ended]}; {UNSURE}")
    return Sent(columns, rows, ended=ended)


async def results(
    connection: AsyncConnection[TupleRow], prepared: Prepared
) -> AsyncIterator[PGresult]:
    """The statement sent, then each row by itself and the last word on it."""
    wire = connection.pgconn
    wire.send_query_params(prepared.statement, prepared.values, param_types=prepared.types)
    wire.set_single_row_mode()
    await connection.wait(generators.send(wire))
    while (result := await connection.wait(generators.fetch(wire))) is not None:
        if result.status in COPYING:
            message = "COPY to or from the caller is not carried; use SELECT or INSERT"
            raise Refused(Refusal.MALFORMED_CALL, message)
        yield result


async def collect(
    connection: AsyncConnection[TupleRow], prepared: Prepared, total_s: float, cap: int
) -> Sent:
    """The rows kept up to the cap, while the statement runs to its end or the deadline.

    An error can follow the last row, when the commit itself fails, so the last word stands.
    """
    columns: list[tuple[str, int]] = []
    rows: list[Values] = []
    got = 0
    ended: Ended = "closed"
    answer = Sent()
    try:
        async with asyncio.timeout(total_s):
            async for result in results(connection, prepared):
                if result.status != ExecStatus.SINGLE_TUPLE:
                    answer = finished(result, rows, ended)
                elif got < cap:
                    columns = columns or named(result)
                    row = [result.get_value(0, at) for at in range(result.nfields)]
                    rows.append(row)
                    got += ROW_BYTES + sum(VALUE_BYTES + len(one or b"") for one in row)
                else:
                    ended = "cap"
    except TimeoutError:
        return cut(columns, rows, "deadline")
    except psycopg.Error:
        return cut(columns, rows, "dropped")
    return answer


async def send(given: ConnDict, prepared: Prepared, timeouts: Timeouts, cap: int) -> Sent:
    """The statement goes once; at the deadline the driver asks the database to cancel it."""
    started = time.perf_counter()
    connection = await opened(given, timeouts)
    try:
        sent = await collect(connection, prepared, timeouts.total_s, cap)
    finally:
        await connection.close()
    return replace(sent, elapsed_ms=round((time.perf_counter() - started) * 1000))
