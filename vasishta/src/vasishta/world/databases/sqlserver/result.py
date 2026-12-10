"""What came back: rows as JSON, every value exact; bytes and an answer too big become files."""

import base64
import json
from datetime import date, time
from decimal import Decimal

from pydantic import BaseModel, JsonValue

from vasishta.config import Config
from vasishta.world.databases.sqlserver.send import Ended, Failure, Sent, Value
from vasishta.world.sandbox.files import UNKNOWN, File, stage

#: The most bytes a value shows as base64: an id, a hash or a key fits, a file does not.
INLINE_BYTES = 64


class SqlserverResponse(BaseModel):
    model_config = {"frozen": True}

    #: None when the statement answers with no table, as an INSERT without OUTPUT.
    columns: list[str] | None = None
    #: Each row a list in the columns' order, since two columns may have one name.
    rows: list[list[JsonValue]] | None = None
    #: How many rows a change touched; none where SQL Server gives no count.
    rowcount: int | None = None
    elapsed_ms: int
    error: Failure | None = None
    file: File | None = None
    ended: Ended = "closed"


def exact(number: Decimal) -> float | str:
    """A decimal as a number, or as its own text where a float would change it."""
    near = float(number)
    return near if Decimal(repr(near)) == number else str(number)


def kept(config: Config, raw: bytes) -> JsonValue:
    """Bytes as base64; long ones as the file they were kept in."""
    if len(raw) > INLINE_BYTES:
        return stage(config, raw, UNKNOWN, None).model_dump(mode="json")
    return base64.b64encode(raw).decode()


def shown(config: Config, value: Value) -> JsonValue:
    """One value as JSON: bytes as base64 or a file, times as ISO 8601, decimals exact."""
    if isinstance(value, bytes | Decimal):
        return kept(config, value) if isinstance(value, bytes) else exact(value)
    if isinstance(value, date | time):
        return value.isoformat()
    return value


def read(sent: Sent, config: Config, limit: int) -> SqlserverResponse:
    """The response; `limit` is the most characters it may take before its rows are a file."""
    out = SqlserverResponse(
        columns=sent.columns,
        rowcount=sent.rowcount,
        elapsed_ms=sent.elapsed_ms,
        error=sent.error,
        ended=sent.ended,
    )
    if sent.columns is None:
        return out
    rows = [[shown(config, value) for value in row] for row in sent.rows]
    inline = out.model_copy(update={"rows": rows})
    if len(inline.model_dump_json()) > limit:
        whole = json.dumps({"columns": out.columns, "rows": rows}, ensure_ascii=False).encode()
        file = stage(config, whole, "application/json", "rows.json")
        return out.model_copy(update={"file": file})
    return inline
