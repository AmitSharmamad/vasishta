"""The wire: the statement posted once, polled while it runs, its partitions read until the cap."""

import asyncio
import time
from collections.abc import AsyncGenerator
from contextlib import aclosing
from dataclasses import dataclass, field, replace
from typing import Literal
from urllib.parse import quote, urlsplit

import httpx
from pydantic import BaseModel, Field, ValidationError

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.snowflake.checks import STATEMENTS
from vasishta.world.security.api.calling import Attachment, Request

Ended = Literal["closed", "deadline", "cap", "dropped"]
Row = list[str | None]

#: What a row and each value in it take beside their text, so that rows of nothing reach the cap.
ROW_BYTES = 7
VALUE_BYTES = 4
#: The answer of a statement still running, whose handle is then asked again.
RUNNING = 202
#: The answers that say a statement ran, or runs; any other carries the reason it did not.
DONE = frozenset({200, RUNNING})
#: The answers that refuse the token itself.
REFUSED = frozenset({401, 403})
#: How long to wait before asking again whether a statement is done: often enough for a short
#: one, seldom enough not to ask without need.
POLL_S = 0.5
#: How long the cancel may take once the deadline has passed.
CANCEL_S = 2
#: Why the rest of an answer did not come.
CUT = {
    "deadline": "no answer within the call's deadline",
    "dropped": "the connection was lost before the answer",
}
#: Why a statement that runs on cannot be followed.
UNHANDLED = "Snowflake gave no handle for the statement it runs"
#: What is known of a call whose answer never came.
UNSURE = "it may or may not have been carried out"


class Column(BaseModel):
    name: str


class Partition(BaseModel):
    rows: int = Field(alias="rowCount")


class Meta(BaseModel):
    """What the SQL API says of a result: its columns, its rows, and how they are split."""

    count: int = Field(alias="numRows")
    columns: list[Column] = Field(alias="rowType")
    partitions: list[Partition] = Field(default_factory=list, alias="partitionInfo")


class Answer(BaseModel):
    """One answer of the SQL API: a result, a statement still running, a partition or a fault."""

    code: str | None = None
    message: str | None = None
    sql_state: str | None = Field(default=None, alias="sqlState")
    handle: str | None = Field(default=None, alias="statementHandle")
    meta: Meta | None = Field(default=None, alias="resultSetMetaData")
    data: list[Row] = Field(default_factory=list)


class Failure(BaseModel):
    """What Snowflake said went wrong, in its own words."""

    model_config = {"frozen": True}

    code: str
    sql_state: str
    message: str


@dataclass(frozen=True)
class Sent:
    #: None when no result came, as when the statement failed.
    columns: list[str] | None = None
    rows: list[Row] = field(default_factory=list)
    #: Snowflake's numRows: the rows of the result, so for a change the rows of its counts.
    rowcount: int | None = None
    elapsed_ms: int = 0
    error: Failure | None = None
    ended: Ended = "closed"


def built(
    http: httpx.AsyncClient, request: Request, attachment: Attachment, timeouts: Timeouts
) -> httpx.Request:
    """The request as it goes: the scheme's headers last, so that they win; its query added."""
    limits = httpx.Timeout(timeouts.read_s, connect=timeouts.connect_s)
    return http.build_request(
        request.method,
        httpx.URL(request.url).copy_merge_params(attachment.query),
        headers=request.headers | attachment.headers,
        content=request.body,
        timeout=limits,
    )


def at(request: Request, method: str, path: str) -> Request:
    """A further request on the same statement, to the same address with the same headers."""
    parts = urlsplit(request.url)
    url = f"{parts.scheme}://{parts.netloc}{path}"
    return Request(method=method, url=url, headers=request.headers)


def handled(handle: str, tail: str = "") -> str:
    return f"{STATEMENTS}/{quote(handle, safe='')}{tail}"


async def asked(http: httpx.AsyncClient, request: httpx.Request) -> tuple[int, Answer]:
    """One answer and its status; a refused token or a body not the API's, raises."""
    response = await http.send(request)
    status = response.status_code
    if status in REFUSED:
        message = (
            "Snowflake refused the call: the access token is not current, its role may not do "
            "this, or a network policy refuses this address"
        )
        raise Refused(Refusal.CREDENTIAL_REJECTED, message)
    try:
        return status, Answer.model_validate_json(response.content)
    except ValidationError:
        message = f"Snowflake answered {status} with a body its SQL API never sends; {UNSURE}"
        raise Refused(Refusal.UNREACHABLE, message) from None


async def answers(
    http: httpx.AsyncClient, request: Request, attachment: Attachment, timeouts: Timeouts
) -> AsyncGenerator[tuple[int, Answer]]:
    """The first answer, each one while the statement runs, then each further partition."""
    status, answer = await asked(http, built(http, request, attachment, timeouts))
    yield status, answer
    handle = answer.handle
    while status == RUNNING:
        if handle is None:
            raise Refused(Refusal.UNREACHABLE, f"{UNHANDLED}; {UNSURE}")
        await asyncio.sleep(POLL_S)
        polled = at(request, "GET", handled(handle))
        status, answer = await asked(http, built(http, polled, attachment, timeouts))
        yield status, answer
    handle = answer.handle or handle
    count = 0 if answer.meta is None or handle is None else len(answer.meta.partitions)
    for part in range(1, count):
        further = at(request, "GET", handled(str(handle), f"?partition={part}"))
        yield await asked(http, built(http, further, attachment, timeouts))


def kept(rows: list[Row], data: list[Row], got: int, cap: int) -> tuple[int, bool]:
    """Rows added while the cap has room; the bytes kept so far, and whether any was left out."""
    for row in data:
        if got >= cap:
            return got, True
        rows.append(row)
        got += ROW_BYTES + sum(VALUE_BYTES + len((one or "").encode()) for one in row)
    return got, False


async def cancelled(
    http: httpx.AsyncClient, request: Request, attachment: Attachment, handle: str | None
) -> None:
    """The statement asked to stop; what came of asking is not waited on past CANCEL_S."""
    if handle is None:
        return
    stop = built(http, at(request, "POST", handled(handle, "/cancel")), attachment, Timeouts())
    # The deadline's answer already says the statement may or may not have run.
    try:
        async with asyncio.timeout(CANCEL_S):
            await http.send(stop)
    except (TimeoutError, httpx.TransportError):
        return


async def stopped(
    http: httpx.AsyncClient, request: Request, attachment: Attachment, heads: list[Answer]
) -> list[str] | None:
    """The statement asked to stop, should it still run; the columns, where they came."""
    handle, columns = last(heads)
    await cancelled(http, request, attachment, handle)
    return columns


def cut(columns: list[str] | None, rows: list[Row], ended: Ended) -> Sent:
    """The rows that came before the answer was cut off; with none, all that is known is why."""
    if not rows:
        raise Refused(Refusal.UNREACHABLE, f"{CUT[ended]}; {UNSURE}")
    return Sent(columns, rows, ended=ended)


def failure(answer: Answer) -> Failure:
    return Failure(
        code=answer.code or "", sql_state=answer.sql_state or "", message=answer.message or ""
    )


def last(heads: list[Answer]) -> tuple[str | None, list[str] | None]:
    """The statement's handle and its columns, from the answers so far; none before they came."""
    handle = next((one.handle for one in reversed(heads) if one.handle is not None), None)
    meta = next((one.meta for one in reversed(heads) if one.meta is not None), None)
    return handle, None if meta is None else [one.name for one in meta.columns]


async def gathered(
    each: AsyncGenerator[tuple[int, Answer]], rows: list[Row], heads: list[Answer], cap: int
) -> Sent:
    """Each answer's rows kept up to the cap, and the answer without them in `heads`."""
    answered = Sent()
    got = 0
    async for status, answer in each:
        heads.append(answer.model_copy(update={"data": []}))
        if status not in DONE:
            return Sent(error=failure(answer))
        if answer.meta is not None:
            answered = Sent([one.name for one in answer.meta.columns], rows, answer.meta.count)
        got, over = kept(rows, answer.data, got, cap)
        if over or (got >= cap and len(rows) < (answered.rowcount or 0)):
            return replace(answered, ended="cap")
    return answered


async def collect(
    http: httpx.AsyncClient, request: Request, attachment: Attachment, timeouts: Timeouts, cap: int
) -> Sent:
    """The rows kept up to the cap, while the statement runs to its end or the deadline."""
    rows: list[Row] = []
    heads: list[Answer] = []
    try:
        async with (
            asyncio.timeout(timeouts.total_s),
            aclosing(answers(http, request, attachment, timeouts)) as each,
        ):
            return await gathered(each, rows, heads, cap)
    except (TimeoutError, httpx.TransportError) as error:
        ended: Ended = "deadline" if isinstance(error, TimeoutError) else "dropped"
        return cut(await stopped(http, request, attachment, heads), rows, ended)
    except Refused as refused:
        if refused.refusal is not Refusal.UNREACHABLE:
            raise
        columns = await stopped(http, request, attachment, heads)
        if not rows:
            raise
        return Sent(columns, rows, ended="dropped")


async def send(
    http: httpx.AsyncClient, request: Request, attachment: Attachment, timeouts: Timeouts, cap: int
) -> Sent:
    """The statement goes once; at the deadline Snowflake is asked to cancel it."""
    started = time.perf_counter()
    sent = await collect(http, request, attachment, timeouts, cap)
    return replace(sent, elapsed_ms=round((time.perf_counter() - started) * 1000))
