"""What came back: rows as JSON, every number exact; an answer too big becomes a file."""

import json
from decimal import Decimal

from pydantic import BaseModel, JsonValue

from vasishta.config import Config
from vasishta.world.databases.clickhouse.send import FORMAT, Ended, Sent
from vasishta.world.sandbox.files import File, stage

#: The file the rows are kept in, and the one an answer in a format of the statement's own is.
ROWS = ("application/json", "rows.json")
TEXT = ("text/plain", "answer.txt")


class Failure(BaseModel):
    """What ClickHouse said went wrong, in its own words."""

    model_config = {"frozen": True}

    code: int
    message: str


class ClickhouseResponse(BaseModel):
    model_config = {"frozen": True}

    #: None when the statement answers with no table, as CREATE TABLE.
    columns: list[str] | None = None
    #: Each column's type in ClickHouse's own words, as 'Nullable(UInt64)'.
    types: list[str] | None = None
    #: Each row a list in the columns' order, since two columns may have one name.
    rows: list[list[JsonValue]] | None = None
    #: The answer as ClickHouse wrote it, where the statement names a FORMAT of its own.
    text: str | None = None
    elapsed_ms: int
    error: Failure | None = None
    file: File | None = None
    ended: Ended = "closed"


def exact(text: str) -> float | str:
    """A number, or its own text where a float would change it."""
    number = float(text)
    return number if Decimal(repr(number)) == Decimal(text) else text


def failure(code: int, body: bytes) -> Failure:
    """The code, and the message as ClickHouse wrote it."""
    return Failure(code=code, message=body.decode(errors="backslashreplace").strip())


def lined(body: bytes) -> list[list[JsonValue]] | None:
    """Each whole line as a JSON list, or none where a line is not JSON.

    The last part is empty, or a line the cap cut short.
    """
    lines = body.decode(errors="replace").split("\n")[:-1]
    try:
        return [json.loads(line, parse_float=exact) for line in lines]
    except ValueError:
        return None


def fitted(
    config: Config, inline: ClickhouseResponse, whole: bytes, limit: int, kind: tuple[str, str]
) -> ClickhouseResponse:
    """The response, or where it is longer than `limit` characters, its rows or text as a file."""
    if len(inline.model_dump_json()) <= limit:
        return inline
    file = stage(config, whole, *kind)
    return inline.model_copy(update={"rows": None, "text": None, "file": file})


def read(sent: Sent, config: Config, limit: int) -> ClickhouseResponse:
    """The response; an error has no rows, and an answer in another format, or not JSON, is text."""
    out = ClickhouseResponse(elapsed_ms=sent.elapsed_ms, ended=sent.ended)
    if sent.code is not None:
        return out.model_copy(update={"error": failure(sent.code, sent.body)})
    found = lined(sent.body) if sent.form == FORMAT else None
    if found is None:
        text = sent.body.decode(errors="backslashreplace") or None
        return fitted(config, out.model_copy(update={"text": text}), sent.body, limit, TEXT)
    columns = [str(one) for one in found[0]] if found else None
    types = [str(one) for one in found[1]] if len(found) > 1 else None
    rows = found[2:]
    whole = json.dumps({"columns": columns, "types": types, "rows": rows}, ensure_ascii=False)
    inline = out.model_copy(update={"columns": columns, "types": types, "rows": rows})
    return fitted(config, inline, whole.encode(), limit, ROWS)
