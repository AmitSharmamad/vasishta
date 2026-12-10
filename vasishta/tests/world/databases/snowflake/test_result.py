"""What came back as JSON: every value Snowflake's own text, and an answer too big a file."""

import json
from pathlib import Path

from vasishta.config import load
from vasishta.world.databases.snowflake.result import read
from vasishta.world.databases.snowflake.send import Failure, Sent

COLUMNS = ["N", "AT", "NOTE"]
ROWS: list[list[str | None]] = [["12345678901234567890.10", "1767225600.000000000", None]]


def test_rows_come_as_snowflakes_text_with_nothing_lost(folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    out = read(Sent(COLUMNS, ROWS, 1, elapsed_ms=5), config, 10_000)
    assert (out.columns, out.rows, out.rowcount, out.file) == (COLUMNS, ROWS, 1, None)
    assert out.elapsed_ms == 5
    assert not any(folder.iterdir())


def test_an_answer_over_the_limit_is_kept_as_a_file(folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    out = read(Sent(COLUMNS, ROWS * 50, 50, ended="cap"), config, 200)
    assert (out.rows, out.ended) == (None, "cap")
    assert out.file is not None
    (kept,) = folder.iterdir()
    assert json.loads(kept.read_text()) == {"columns": COLUMNS, "rows": ROWS * 50}


def test_a_failed_statement_has_no_rows(folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    fault = Failure(code="002003", sql_state="42S02", message="Object does not exist.")
    out = read(Sent(error=fault), config, 10_000)
    assert (out.columns, out.rows, out.error) == (None, None, fault)
