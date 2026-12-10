"""The wire: the statement posted once, its job asked after until done, its pages read to a cap."""

import asyncio
import json
import time
from dataclasses import dataclass, field, replace
from typing import Literal
from urllib.parse import quote

import httpx
from pydantic import BaseModel, Field, JsonValue, ValidationError

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.bigquery.checks import PAGE_ROWS, Prepared, waiting_ms
from vasishta.world.security.api.calling import Attachment, Request

Ended = Literal["closed", "deadline", "cap", "dropped"]

#: How much longer than the server's own wait an ask may take, for the answer to come back.
GRACE_S = 10
#: The least time between two asks after an unfinished job, so a wait of nothing does not spin.
POLL_S = 0.5
#: Why the rest of an answer did not come.
CUT = {
    "deadline": "no answer within the call's deadline",
    "dropped": "the connection was lost before the answer",
}
#: What is known of a call whose answer never came.
UNSURE = "it may or may not have been carried out"


class Failure(BaseModel):
    """What BigQuery said went wrong, in its own words."""

    model_config = {"frozen": True}

    #: Its word for the kind of fault: 'notFound', 'invalidQuery', 'accessDenied'.
    reason: str = ""
    message: str
    location: str | None = None


class Fault(BaseModel):
    model_config = {"frozen": True}

    message: str
    status: str = ""
    errors: list[Failure] = Field(default_factory=list)


class Failed(BaseModel):
    """An answer that is not a success: Google's error, with BigQuery's faults inside it."""

    model_config = {"frozen": True}

    error: Fault


class Column(BaseModel):
    """One field of the answer's schema; a record names its own fields."""

    model_config = {"frozen": True}

    name: str
    type: str
    mode: str = "NULLABLE"
    fields: list["Column"] = Field(default_factory=list)


class Table(BaseModel):
    model_config = {"frozen": True}

    fields: list[Column]


class Job(BaseModel):
    model_config = {"frozen": True}

    job_id: str = Field(alias="jobId")
    location: str | None = None


class Page(BaseModel):
    """What a query or an ask after its job answers: the job, whether it is done, and rows."""

    model_config = {"frozen": True}

    job: Job = Field(alias="jobReference")
    complete: bool = Field(alias="jobComplete")
    table: Table | None = Field(default=None, alias="schema")
    #: Each row as BigQuery writes it: {'f': [{'v': ...}]}.
    rows: list[JsonValue] = Field(default_factory=list)
    total: str | None = Field(default=None, alias="totalRows")
    changed: str | None = Field(default=None, alias="numDmlAffectedRows")
    token: str | None = Field(default=None, alias="pageToken")


@dataclass(frozen=True)
class Api:
    """What every ask of one call carries: the client, the sign-in, the project, the timeouts."""

    http: httpx.AsyncClient
    attachment: Attachment
    project: str
    timeouts: Timeouts


@dataclass(frozen=True)
class Sent:
    #: The answer's schema; none when the statement answers with no table.
    columns: list[Column] | None = None
    rows: list[JsonValue] = field(default_factory=list)
    rowcount: int | None = None
    elapsed_ms: int = 0
    error: Failure | None = None
    ended: Ended = "closed"


def answered(response: httpx.Response) -> Page | Failure:
    """A page, or BigQuery's first fault; an answer that is neither is not BigQuery's."""
    if response.status_code == httpx.codes.UNAUTHORIZED:
        message = "Google refused the sign-in: the user must sign in to Google again"
        raise Refused(Refusal.CREDENTIAL_REJECTED, message)
    try:
        if response.is_success:
            return Page.model_validate_json(response.content)
        fault = Failed.model_validate_json(response.content).error
    except ValidationError:
        if response.is_success:
            raise Refused(Refusal.UNREACHABLE, "the answer is not one BigQuery gives") from None
        return Failure(reason=str(response.status_code), message=response.reason_phrase)
    return fault.errors[0] if fault.errors else Failure(reason=fault.status, message=fault.message)


def waited(api: Api) -> httpx.Timeout:
    return httpx.Timeout(api.timeouts.read_s + GRACE_S, connect=api.timeouts.connect_s)


async def posted(api: Api, request: Request) -> Page | Failure:
    response = await api.http.request(
        request.method,
        request.url,
        content=request.body,
        headers={**request.headers, **api.attachment.headers},
        params=api.attachment.query,
        timeout=waited(api),
    )
    return answered(response)


def placed(job: Job) -> dict[str, str]:
    """Where the job runs, which every ask after it must name."""
    return {} if job.location is None else {"location": job.location}


async def polled(api: Api, job: Job, token: str | None) -> Page | Failure:
    """The job asked after once; the server waits a while for it before it answers."""
    query = {
        **placed(job),
        "timeoutMs": str(waiting_ms(api.timeouts)),
        "maxResults": str(PAGE_ROWS),
        "formatOptions.useInt64Timestamp": "true",
    }
    response = await api.http.get(
        f"{api.project}/queries/{quote(job.job_id, safe='')}",
        params={**query, **({} if token is None else {"pageToken": token}), **api.attachment.query},
        headers=api.attachment.headers,
        timeout=waited(api),
    )
    return answered(response)


async def cancelled(api: Api, job: Job) -> None:
    """Asked once, not waited on past the time to connect; a job already over just says so."""
    try:
        await api.http.post(
            f"{api.project}/jobs/{quote(job.job_id, safe='')}/cancel",
            params={**placed(job), **api.attachment.query},
            headers=api.attachment.headers,
            timeout=httpx.Timeout(api.timeouts.connect_s),
        )
    except httpx.HTTPError:
        return


def size(row: JsonValue) -> int:
    return len(json.dumps(row, ensure_ascii=False))


def kept(seen: list[Page], cap: int) -> tuple[list[JsonValue], bool]:
    """The rows of every page while they are under the cap, and whether some were left."""
    rows: list[JsonValue] = []
    got = 0
    for row in (row for page in seen for row in page.rows):
        if got >= cap:
            return rows, True
        rows.append(row)
        got += size(row)
    return rows, False


def count(page: Page) -> int | None:
    """The rows changed, or else the rows answered; none where BigQuery counts neither."""
    given = page.changed or page.total
    return None if given is None else int(given)


def gathered(seen: list[Page], cap: int) -> Sent:
    """The rows up to the cap; a statement with no table answers its count alone."""
    last = seen[-1]
    if last.table is None:
        return Sent(rowcount=count(last))
    rows, left = kept(seen, cap)
    ended: Ended = "cap" if left or last.token is not None else "closed"
    return Sent(last.table.fields, rows, count(last), ended=ended)


def cut(seen: list[Page], cap: int, ended: Ended) -> Sent:
    """The rows that came before the answer was cut off; with none, all that is known is why."""
    rows, _ = kept(seen, cap)
    if not rows:
        raise Refused(Refusal.UNREACHABLE, f"{CUT[ended]}; {UNSURE}")
    columns = next((page.table.fields for page in reversed(seen) if page.table), None)
    return Sent(columns, rows, ended=ended)


async def rest(api: Api, page: Page, seen: list[Page], cap: int) -> Failure | None:
    """Asked after until done, then page by page while there are more and the cap is not met."""
    while not page.complete or (page.token is not None and not kept(seen, cap)[1]):
        if not page.complete:
            await asyncio.sleep(POLL_S)
        got = await polled(api, page.job, page.token if page.complete else None)
        if isinstance(got, Failure):
            return got
        seen.append(got)
        page = got
    return None


async def collect(api: Api, request: Request, cap: int, seen: list[Page]) -> Sent:
    """Every page kept in `seen` as it comes, so that a cut answer still has its rows."""
    first = await posted(api, request)
    if isinstance(first, Failure):
        return Sent(error=first)
    seen.append(first)
    failure = await rest(api, first, seen, cap)
    return gathered(seen, cap) if failure is None else Sent(error=failure)


async def stopped(api: Api, seen: list[Page], cap: int, ended: Ended) -> Sent:
    """A job that is known is asked to stop; then the rows that came before it was cut off."""
    if seen:
        await cancelled(api, seen[0].job)
    return cut(seen, cap, ended)


async def send(
    http: httpx.AsyncClient, prepared: Prepared, attachment: Attachment, cap: int
) -> Sent:
    """The statement goes once; at the deadline or a lost answer its job is asked to stop."""
    started = time.perf_counter()
    api = Api(http, attachment, prepared.project, prepared.timeouts)
    seen: list[Page] = []
    try:
        async with asyncio.timeout(api.timeouts.total_s):
            sent = await collect(api, prepared.request, cap, seen)
    except TimeoutError:
        sent = await stopped(api, seen, cap, "deadline")
    except httpx.HTTPError:
        sent = await stopped(api, seen, cap, "dropped")
    return replace(sent, elapsed_ms=round((time.perf_counter() - started) * 1000))
