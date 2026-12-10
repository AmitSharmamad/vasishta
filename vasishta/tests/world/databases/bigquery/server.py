"""A local BigQuery: queries, asks after a job, pages and cancels, answered as Google answers."""

import asyncio
import json
from dataclasses import dataclass, field
from datetime import UTC, datetime
from urllib.parse import parse_qsl
from uuid import UUID

import httpx
from pydantic import HttpUrl, JsonValue, SecretStr

from tests.world.fakes import Receive, Scope, Send, body_of, reply
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.bigquery.call import BigqueryCall, Param
from vasishta.world.databases.bigquery.checks import check
from vasishta.world.databases.bigquery.config import BigqueryConfig
from vasishta.world.databases.bigquery.send import Sent, send
from vasishta.world.security.api.oauth import OAuth
from vasishta.world.security.auth import Auth

HOST = "bigquery.googleapis.com"
PROJECT = "/bigquery/v2/projects/shop-1"
ACCESS = "a-user-token"
JOB: JsonValue = {"projectId": "shop-1", "jobId": "job_1", "location": "EU"}
SIGN_IN = OAuth(
    allowed_hosts=[HOST],
    grant="authorization_code",
    token_url=HttpUrl("https://oauth2.googleapis.com/token"),
)
AUTH = Auth(id=UUID(int=0), kind="api", config=SIGN_IN)
CAP = 1024 * 1024
JSON = b"application/json"
#: Two columns, a name and a count, as BigQuery writes a schema.
FIELDS: list[JsonValue] = [
    {"name": "name", "type": "STRING", "mode": "NULLABLE"},
    {"name": "count", "type": "INTEGER", "mode": "NULLABLE"},
]


def row(*values: JsonValue) -> JsonValue:
    """A row as BigQuery writes it."""
    return {"f": [{"v": one} for one in values]}


@dataclass(frozen=True)
class Asked:
    method: str
    path: str
    query: dict[str, str]
    headers: dict[str, str]
    body: bytes


@dataclass
class Vendor:
    """Answers each ask from what the test set: pages of rows, unfinished asks, a fault, a delay."""

    fields: list[JsonValue] = field(default_factory=FIELDS.copy)
    #: The rows of each page in turn; none is one page with no rows.
    pages: list[list[JsonValue]] = field(default_factory=list)
    #: How many asks answer that the job is not done yet.
    unfinished: int = 0
    slow_s: float = 0
    failure: tuple[int, bytes] | None = None
    changed: str | None = None
    #: A job that runs long: each unfinished answer is held for the ask's own timeoutMs.
    holding: bool = False
    #: What every ask after the first raises, as a connection lost or an answer that cannot be read.
    breaks: httpx.HTTPError | None = None
    seen: list[Asked] = field(default_factory=list)
    cancelled: list[str] = field(default_factory=list)

    async def app(self, scope: Scope, receive: Receive, send: Send) -> None:
        method, path, raw = scope["method"], scope["path"], scope["query_string"]
        assert isinstance(method, str)
        assert isinstance(path, str)
        assert isinstance(raw, bytes)
        listed = scope["headers"]
        assert isinstance(listed, list)
        headers = {key.decode(): value.decode() for key, value in listed}
        query = dict(parse_qsl(raw.decode()))
        self.seen.append(Asked(method, path, query, headers, await body_of(receive)))
        await asyncio.sleep(self.slow_s)
        if path.endswith("/cancel"):
            self.cancelled.append(path)
            await reply(send, 200, JSON, b"{}")
            return
        if self.breaks is not None and len(self.seen) > 1:
            raise self.breaks
        if self.holding and self.unfinished:
            await asyncio.sleep(int(self.waited(query)) / 1000)
        if self.failure is not None:
            status, payload = self.failure
            await reply(send, status, JSON, payload)
            return
        await reply(send, 200, JSON, json.dumps(self.page(query.get("pageToken"))).encode())

    def waited(self, query: dict[str, str]) -> str:
        """The ask's timeoutMs: in the query of a poll, in the body of the first ask."""
        if "timeoutMs" in query:
            return query["timeoutMs"]
        return str(json.loads(self.seen[-1].body)["timeoutMs"])

    def page(self, token: str | None) -> JsonValue:
        """One answer: unfinished while the test says so, then the page the token names."""
        if self.unfinished:
            self.unfinished -= 1
            return {"kind": "bigquery#queryResponse", "jobReference": JOB, "jobComplete": False}
        at = int(token or 0)
        total = sum(len(one) for one in self.pages)
        answer: dict[str, JsonValue] = {"jobReference": JOB, "jobComplete": True}
        if self.changed is not None:
            return {**answer, "numDmlAffectedRows": self.changed}
        answer |= {"schema": {"fields": self.fields}, "rows": self.pages[at] if self.pages else []}
        answer["totalRows"] = str(total)
        if at + 1 < len(self.pages):
            answer["pageToken"] = str(at + 1)
        return answer


def failed(status: int, reason: str, message: str) -> tuple[int, bytes]:
    """Google's error, with BigQuery's fault inside it."""
    fault = {"reason": reason, "message": message, "location": "q"}
    error = {"code": status, "message": message, "status": "INVALID_ARGUMENT", "errors": [fault]}
    return status, json.dumps({"error": error}).encode()


def config(**overrides: object) -> BigqueryConfig:
    made = BigqueryConfig(project="shop-1", version="v2", hash="h")
    return made.model_copy(update=overrides)


async def run(
    vendor: Vendor,
    statement: str = "SELECT name, count FROM shop.orders",
    params: list[Param] | None = None,
    timeouts: Timeouts | None = None,
    cap: int = CAP,
) -> Sent:
    """The statement checked and sent to the vendor, with the user's token attached."""
    call = BigqueryCall(service="shop", statement=statement, params=params or [])
    prepared = check(call, config(timeouts=timeouts or Timeouts()), AUTH)
    attachment = SIGN_IN.attach(SecretStr(ACCESS), prepared.request, datetime.now(UTC))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=vendor.app)) as http:
        return await send(http, prepared, attachment, cap)
