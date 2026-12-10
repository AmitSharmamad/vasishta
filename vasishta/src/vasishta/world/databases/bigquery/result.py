"""What came back: rows as JSON, every value exact; bytes and an answer too big become files."""

import base64
import binascii
import json
import math
from collections.abc import Callable
from decimal import Decimal

from pydantic import BaseModel, JsonValue
from pydantic_core import from_json

from vasishta.config import Config
from vasishta.world.databases.bigquery.send import Column, Ended, Failure, Sent
from vasishta.world.sandbox.files import UNKNOWN, File, stage

#: The most bytes a value shows as base64: an id, a hash or a key fits, a file does not.
INLINE_BYTES = 64
#: The types whose value is a record of named fields, by BigQuery's old name and its new.
RECORDS = frozenset({"RECORD", "STRUCT"})


class BigqueryResponse(BaseModel):
    model_config = {"frozen": True}

    #: None when the statement answers with no table, as an INSERT.
    columns: list[str] | None = None
    #: Each row a list in the columns' order; a record is an object, a repeated field a list.
    rows: list[list[JsonValue]] | None = None
    #: The rows answered or changed, as BigQuery counts them; none where it did not.
    rowcount: int | None = None
    elapsed_ms: int
    error: Failure | None = None
    file: File | None = None
    ended: Ended = "closed"


def text(given: str) -> JsonValue:
    """BigQuery's own text: a numeric longer than any float, a date, a time, a place."""
    return given


def integer(given: str) -> JsonValue:
    return int(given)


def exact(given: str) -> float | str:
    """A float, or its own text where a float would change it; NaN and the infinities as text."""
    number = float(given)
    if not math.isfinite(number):
        return given
    return number if Decimal(repr(number)) == Decimal(given) else given


def truth(given: str) -> JsonValue:
    return given == "true"


def parsed(given: str) -> JsonValue:
    """JSON as itself; what our answer cannot hold, as a depth, as its text."""
    try:
        from_json(given)
        value: JsonValue = json.loads(given, parse_float=exact)
    except (ValueError, ArithmeticError):
        return given
    return value


KINDS: dict[str, Callable[[str], JsonValue]] = {
    "INTEGER": integer,
    "INT64": integer,
    "FLOAT": exact,
    "FLOAT64": exact,
    "BOOLEAN": truth,
    "BOOL": truth,
    "JSON": parsed,
}


def kept(config: Config, given: str) -> JsonValue:
    """Bytes as BigQuery sends them, base64, or the file they were kept in when long."""
    try:
        data = base64.b64decode(given, validate=True)
    except binascii.Error:
        return given
    if len(data) <= INLINE_BYTES:
        return given
    return stage(config, data, UNKNOWN, None).model_dump(mode="json")


def inner(cell: JsonValue) -> JsonValue:
    """The value a cell holds under its 'v'."""
    return cell.get("v") if isinstance(cell, dict) else None


def cells(record: JsonValue) -> list[JsonValue]:
    """The values of a row or a record, in its fields' order."""
    parts = record.get("f") if isinstance(record, dict) else None
    return [inner(one) for one in parts] if isinstance(parts, list) else []


def single(config: Config, column: Column, raw: JsonValue) -> JsonValue:
    """One value read by its field's type; a record as an object of its own fields."""
    if column.type in RECORDS:
        values = cells(raw)
        return {
            part.name: shown(config, part, got)
            for part, got in zip(column.fields, values, strict=True)
        }
    if column.type == "BYTES":
        return kept(config, str(raw))
    return KINDS.get(column.type, text)(str(raw))


def shown(config: Config, column: Column, raw: JsonValue) -> JsonValue:
    """A value as JSON; a repeated field as the list of its members."""
    if raw is None:
        return None
    if column.mode == "REPEATED" and isinstance(raw, list):
        return [single(config, column, inner(one)) for one in raw]
    return single(config, column, raw)


def loaded(sent: Sent, config: Config) -> list[list[JsonValue]]:
    """The rows, each value read by its column's type."""
    columns = sent.columns or []
    return [
        [shown(config, column, raw) for column, raw in zip(columns, cells(row), strict=True)]
        for row in sent.rows
    ]


def read(sent: Sent, config: Config, limit: int) -> BigqueryResponse:
    """The response; `limit` is the most characters it may take before its rows are a file."""
    out = BigqueryResponse(
        columns=None if sent.columns is None else [one.name for one in sent.columns],
        rowcount=sent.rowcount,
        elapsed_ms=sent.elapsed_ms,
        error=sent.error,
        ended=sent.ended,
    )
    if sent.columns is None:
        return out
    rows = loaded(sent, config)
    inline = out.model_copy(update={"rows": rows})
    if len(inline.model_dump_json()) > limit:
        whole = json.dumps({"columns": out.columns, "rows": rows}, ensure_ascii=False).encode()
        file = stage(config, whole, "application/json", "rows.json")
        return out.model_copy(update={"file": file})
    return inline
