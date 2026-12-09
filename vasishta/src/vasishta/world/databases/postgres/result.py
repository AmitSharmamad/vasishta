"""What came back: rows as JSON, every value exact; bytes and an answer too big become files."""

import base64
import json
import math
from decimal import Decimal

from psycopg import postgres
from psycopg.abc import Buffer
from psycopg.adapt import AdaptersMap, Loader, Transformer
from psycopg.errors import Diagnostic
from psycopg.pq import Escaping, Format
from pydantic import BaseModel, JsonValue
from pydantic_core import from_json

from vasishta.config import Config
from vasishta.world.databases.postgres.send import Ended, Sent
from vasishta.world.sandbox.files import UNKNOWN, File, stage

#: The most bytes a value shows as base64: an id, a hash or a key fits, a file does not.
INLINE_BYTES = 64
#: A value as it is loaded: bytes stay bytes until they are shown or kept.
Loaded = JsonValue | bytes


class Failure(BaseModel):
    """What the database said went wrong, in its own words."""

    model_config = {"frozen": True}

    #: The SQLSTATE, five characters.
    code: str
    message: str
    detail: str | None = None
    hint: str | None = None
    #: The character of the statement it points at, counted from 1.
    position: int | None = None


class PostgresResponse(BaseModel):
    model_config = {"frozen": True}

    #: None when the statement answers with no table, as an INSERT without RETURNING.
    columns: list[str] | None = None
    #: Each row a list in the columns' order, since two columns may have one name.
    rows: list[list[JsonValue]] | None = None
    #: The rows answered or changed, as Postgres counts them; none where it did not.
    rowcount: int | None = None
    elapsed_ms: int
    error: Failure | None = None
    file: File | None = None
    ended: Ended = "closed"


def exact(text: str) -> float | str:
    """A number inside a JSON value, or its own text where a float would change it."""
    number = float(text)
    return number if Decimal(repr(number)) == Decimal(text) else text


class Text(Loader):
    """Postgres's own text: a date can be 'infinity' and a numeric longer than any float."""

    def load(self, data: Buffer) -> Loaded:
        return bytes(data).decode(errors="backslashreplace")


class Integer(Loader):
    def load(self, data: Buffer) -> Loaded:
        return int(bytes(data))


class Float(Loader):
    """A float; NaN and the infinities as their text, since JSON has no such numbers."""

    def load(self, data: Buffer) -> Loaded:
        number = float(bytes(data))
        return number if math.isfinite(number) else bytes(data).decode()


class Boolean(Loader):
    def load(self, data: Buffer) -> Loaded:
        return bytes(data) == b"t"


class Binary(Loader):
    def load(self, data: Buffer) -> Loaded:
        return Escaping().unescape_bytea(data)


class Json(Loader):
    """JSON as itself; what our answer cannot hold, as half a character or a depth, as its text."""

    def load(self, data: Buffer) -> Loaded:
        text = bytes(data).decode(errors="backslashreplace")
        try:
            from_json(text)
            value: JsonValue = json.loads(text, parse_float=exact)
        except (ValueError, ArithmeticError):
            return text
        return value


KINDS: dict[str, type[Loader]] = {
    "int2": Integer,
    "int4": Integer,
    "int8": Integer,
    "oid": Integer,
    "float4": Float,
    "float8": Float,
    "bool": Boolean,
    "bytea": Binary,
    "json": Json,
    "jsonb": Json,
}
#: What the driver loads a type by that it does not know.
ANY = 0


def loaders() -> AdaptersMap:
    """The driver's reading of arrays, over ours of everything an array or a column holds."""
    made = AdaptersMap(postgres.adapters)
    made.register_loader(ANY, Text)
    for one in postgres.types:
        made.register_loader(one.oid, KINDS.get(one.name, Text))
    return made


LOADERS = loaders()


def shown(config: Config, value: Loaded | list[Loaded]) -> JsonValue:
    """The value as JSON: bytes as base64, or as the file they were kept in."""
    if isinstance(value, list):
        return [shown(config, one) for one in value]
    if isinstance(value, bytes) and len(value) > INLINE_BYTES:
        return stage(config, value, UNKNOWN, None).model_dump(mode="json")
    return base64.b64encode(value).decode() if isinstance(value, bytes) else value


def loaded(sent: Sent, config: Config) -> list[list[JsonValue]]:
    """The rows, each value read by its column's type."""
    reader = Transformer(LOADERS)
    by = [reader.get_loader(kind, Format.TEXT).load for _, kind in sent.columns or []]
    return [
        [
            None if raw is None else shown(config, load(raw))
            for load, raw in zip(by, row, strict=True)
        ]
        for row in sent.rows
    ]


def failure(error: Diagnostic) -> Failure:
    return Failure(
        code=error.sqlstate or "",
        message=error.message_primary or "",
        detail=error.message_detail,
        hint=error.message_hint,
        position=None if error.statement_position is None else int(error.statement_position),
    )


def read(sent: Sent, config: Config, limit: int) -> PostgresResponse:
    """The response; `limit` is the most characters it may take before its rows are a file."""
    out = PostgresResponse(
        columns=None if sent.columns is None else [name for name, _ in sent.columns],
        rowcount=sent.rowcount,
        elapsed_ms=sent.elapsed_ms,
        error=None if sent.error is None else failure(sent.error),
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
