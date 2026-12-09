"""What came back, one shape for rows, a change and an error; bytes and long answers are files."""

import base64
import json
import math

from pydantic import BaseModel, JsonValue

from vasishta.config import Config
from vasishta.world.databases.sqlite.send import Ended, Failure, Sent, Value
from vasishta.world.sandbox.files import UNKNOWN, File, stage

#: The most bytes a value shows as base64: an id, a hash or a key fits, a file does not.
INLINE_BYTES = 64


class SqliteResponse(BaseModel):
    model_config = {"frozen": True}

    #: None when the statement answers with no table, as an INSERT without RETURNING.
    columns: list[str] | None = None
    #: Each row a list in the columns' order, since two columns may have one name.
    rows: list[list[JsonValue]] | None = None
    #: How many rows a change touched; none where SQLite gives no count.
    rowcount: int | None = None
    elapsed_ms: int
    error: Failure | None = None
    file: File | None = None
    ended: Ended = "closed"


def kept(config: Config, raw: bytes) -> JsonValue:
    """Bytes marked as such, since a SQLite column may hold text as well; long ones as a file."""
    if len(raw) > INLINE_BYTES:
        return stage(config, raw, UNKNOWN, None).model_dump(mode="json")
    return {"base64": base64.b64encode(raw).decode()}


def shown(config: Config, value: Value) -> JsonValue:
    """One value as JSON, exact; JSON has no infinity, so it is given as the word."""
    if isinstance(value, bytes):
        return kept(config, value)
    if isinstance(value, float) and math.isinf(value):
        return json.dumps(value)
    return value


def read(sent: Sent, config: Config, limit: int) -> SqliteResponse:
    """The response; `limit` is the most characters it may take before the rows are a file."""
    out = SqliteResponse(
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
