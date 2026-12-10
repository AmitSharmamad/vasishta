"""What came back: rows as Snowflake's own text, every value exact; an answer too big is a file."""

import json

from pydantic import BaseModel

from vasishta.config import Config
from vasishta.world.databases.snowflake.send import Ended, Failure, Row, Sent
from vasishta.world.sandbox.files import File, stage


class SnowflakeResponse(BaseModel):
    model_config = {"frozen": True}

    #: None when no result came, as when the statement failed.
    columns: list[str] | None = None
    #: Each row a list in the columns' order, each value Snowflake's text, since two columns may
    #: have one name and a number may be longer than a float.
    rows: list[Row] | None = None
    #: The rows answered, or for a change the rows of its counts, as Snowflake counts them.
    rowcount: int | None = None
    elapsed_ms: int
    error: Failure | None = None
    file: File | None = None
    ended: Ended = "closed"


def read(sent: Sent, config: Config, limit: int) -> SnowflakeResponse:
    """The response; `limit` is the most characters it may take before its rows are a file."""
    out = SnowflakeResponse(
        columns=sent.columns,
        rowcount=sent.rowcount,
        elapsed_ms=sent.elapsed_ms,
        error=sent.error,
        ended=sent.ended,
    )
    if sent.columns is None:
        return out
    inline = out.model_copy(update={"rows": sent.rows})
    if len(inline.model_dump_json()) > limit:
        whole = json.dumps({"columns": out.columns, "rows": sent.rows}, ensure_ascii=False).encode()
        file = stage(config, whole, "application/json", "rows.json")
        return out.model_copy(update={"file": file})
    return inline
