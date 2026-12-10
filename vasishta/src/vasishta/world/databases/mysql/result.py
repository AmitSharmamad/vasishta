"""What came back: rows as JSON, every value exact; bytes and an answer too big become files."""

import base64
import json
from collections.abc import Callable
from decimal import Decimal

from pydantic import BaseModel, JsonValue
from pydantic_core import from_json
from pymysql.constants import FIELD_TYPE

from vasishta.config import Config
from vasishta.world.databases.mysql.send import Ended, Failure, Sent
from vasishta.world.sandbox.files import UNKNOWN, File, stage

#: The most bytes a value shows as base64: an id, a hash or a key fits, a file does not.
INLINE_BYTES = 64
#: A value as it is loaded: bytes stay bytes until they are shown or kept.
Loaded = JsonValue | bytes


class MysqlResponse(BaseModel):
    model_config = {"frozen": True}

    #: None when the statement answers with no table, as an INSERT.
    columns: list[str] | None = None
    #: Each row a list in the columns' order, since two columns may have one name.
    rows: list[list[JsonValue]] | None = None
    #: The rows answered, or for a change those it touched.
    rowcount: int | None = None
    elapsed_ms: int
    error: Failure | None = None
    file: File | None = None
    ended: Ended = "closed"


def exact(text: str) -> float | str:
    """A number inside a JSON value, or its own text where a float would change it."""
    number = float(text)
    return number if Decimal(repr(number)) == Decimal(text) else text


def integer(raw: bytes) -> Loaded:
    return int(raw)


def number(raw: bytes) -> Loaded:
    return float(raw)


def binary(raw: bytes) -> Loaded:
    return raw


def text(raw: bytes) -> Loaded:
    """MySQL's own text; a column of bytes that are not UTF-8 stays the bytes it is."""
    try:
        return raw.decode()
    except UnicodeDecodeError:
        return raw


def document(raw: bytes) -> Loaded:
    """JSON as itself; what our answer cannot hold, as a depth or a long number, as its text."""
    written = raw.decode(errors="backslashreplace")
    try:
        from_json(written)
        value: JsonValue = json.loads(written, parse_float=exact)
    except (ValueError, ArithmeticError):
        return written
    return value


#: How a column is read by its type; every other type, as a decimal or a date, is MySQL's text.
KINDS: dict[int, Callable[[bytes], Loaded]] = {
    FIELD_TYPE.TINY: integer,
    FIELD_TYPE.SHORT: integer,
    FIELD_TYPE.LONG: integer,
    FIELD_TYPE.INT24: integer,
    FIELD_TYPE.LONGLONG: integer,
    FIELD_TYPE.YEAR: integer,
    FIELD_TYPE.FLOAT: number,
    FIELD_TYPE.DOUBLE: number,
    FIELD_TYPE.JSON: document,
    FIELD_TYPE.BIT: binary,
    FIELD_TYPE.GEOMETRY: binary,
}


def shown(config: Config, value: Loaded) -> JsonValue:
    """The value as JSON: bytes as base64, or as the file they were kept in."""
    if not isinstance(value, bytes):
        return value
    if len(value) > INLINE_BYTES:
        return stage(config, value, UNKNOWN, None).model_dump(mode="json")
    return base64.b64encode(value).decode()


def loaded(sent: Sent, config: Config) -> list[list[JsonValue]]:
    """The rows, each value read by its column's type."""
    by = [KINDS.get(kind, text) for _, kind in sent.columns or []]
    return [
        [
            None if raw is None else shown(config, load(raw))
            for load, raw in zip(by, row, strict=True)
        ]
        for row in sent.rows
    ]


def read(sent: Sent, config: Config, limit: int) -> MysqlResponse:
    """The response; `limit` is the most characters it may take before its rows are a file."""
    out = MysqlResponse(
        columns=None if sent.columns is None else [name for name, _ in sent.columns],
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
