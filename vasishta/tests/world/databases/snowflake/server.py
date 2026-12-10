"""A local stand-in for Snowflake's SQL API: answers set by the test, and all it was sent."""

import json
from dataclasses import dataclass, field
from urllib.parse import parse_qs
from uuid import UUID

import httpx
from pydantic import JsonValue

from tests.world.fakes import Receive, Scope, Send, body_of, reply
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.snowflake.call import SnowflakeCall
from vasishta.world.databases.snowflake.checks import Prepared, check
from vasishta.world.databases.snowflake.config import SnowflakeConfig
from vasishta.world.databases.snowflake.send import Row, Sent, send
from vasishta.world.security.api.calling import Attachment
from vasishta.world.security.api.key import Key
from vasishta.world.security.auth import Auth

HOST = "acme.snowflakecomputing.com"
URL = f"https://{HOST}"
HANDLE = "01b2-0000-handle"
STATEMENTS = "/api/v2/statements"
KEY = Key(allowed_hosts=[HOST], place="header", name="Authorization", prefix="Bearer")
AUTH = Auth(id=UUID(int=0), kind="api", config=KEY)
CONFIG = SnowflakeConfig(url=URL, version="1", hash="")
ATTACHMENT = Attachment(headers={"Authorization": "Bearer a-token"})
CAP = 1024 * 1024
TIMEOUTS = Timeouts()
JSON = b"application/json"
Seen = tuple[str, str, str, dict[str, str], bytes]


@dataclass
class Vendor:
    """Runs a statement as the test set it: its rows by partition, its waits, or a fault."""

    columns: list[str]
    partitions: list[list[Row]]
    #: How many times a statement is still running when it is asked about.
    running: int = 0
    #: Never done, until it is cancelled.
    stuck: bool = False
    #: A status, a type and a body that one request gets in place of its answer.
    fault: tuple[int, bytes, bytes] | None = None
    #: Which request gets the fault, counted from 0: the statement posted is the first.
    at: int = 0
    #: The result comes without its handle, as the API's documents allow.
    bare: bool = False
    seen: list[Seen] = field(default_factory=list)

    async def app(self, scope: Scope, receive: Receive, send: Send) -> None:
        method, path = str(scope["method"]), str(scope["path"])
        query, raw = scope["query_string"], scope["headers"]
        assert isinstance(query, bytes)
        assert isinstance(raw, list)
        headers = {k.decode(): v.decode() for k, v in raw}
        self.seen.append((method, path, query.decode(), headers, await body_of(receive)))
        if self.fault is not None and len(self.seen) - 1 == self.at:
            await reply(send, *self.fault)
            return
        status, body = self.answer(method, path, parse_qs(query.decode()))
        await reply(send, status, JSON, json.dumps(body).encode())

    def answer(self, method: str, path: str, query: dict[str, list[str]]) -> tuple[int, JsonValue]:
        if path.endswith("/cancel"):
            return 200, {"code": "000604", "message": "cancelled", "statementHandle": HANDLE}
        if "partition" in query:
            return 200, {"data": self.rows(int(query["partition"][0]))}
        return self.result(method, query)

    def rows(self, part: int) -> list[JsonValue]:
        return [list[JsonValue](row) for row in self.partitions[part]]

    def result(self, method: str, query: dict[str, list[str]]) -> tuple[int, JsonValue]:
        """Posted, it runs on; then still running while the test says so; then the result."""
        if method == "POST":
            assert query == {"async": ["true"]}
            return 202, {"code": "333334", "message": "in progress", "statementHandle": HANDLE}
        if self.stuck or self.running > 0:
            self.running -= 1
            return 202, {"code": "333334", "message": "in progress", "statementHandle": HANDLE}
        meta: JsonValue = {
            "numRows": sum(len(part) for part in self.partitions),
            "format": "jsonv2",
            "rowType": [{"name": name, "type": "text"} for name in self.columns],
            "partitionInfo": [{"rowCount": len(part)} for part in self.partitions],
        }
        first = self.rows(0) if self.partitions else []
        answer: dict[str, JsonValue] = {"resultSetMetaData": meta, "data": first}
        if not self.bare:
            answer["statementHandle"] = HANDLE
        return 200, answer


def prepared(statement: str = "SELECT 1", params: list[JsonValue] | None = None) -> Prepared:
    call = SnowflakeCall.model_validate(
        {"service": "acme", "statement": statement, "params": params or []}
    )
    return check(call, CONFIG, AUTH)


async def run(
    vendor: Vendor, statement: str = "SELECT 1", timeouts: Timeouts = TIMEOUTS, cap: int = CAP
) -> Sent:
    """The statement sent to the stand-in, as the tool sends it."""
    made = prepared(statement)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=vendor.app)) as http:
        return await send(http, made.request, ATTACHMENT, timeouts, cap)
