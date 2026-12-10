"""Values out of MySQL as JSON: each read by its column's type, and nothing of it lost."""

import json
import sys
from pathlib import Path

from pydantic import JsonValue

from tests.world.databases.mysql.server import port, run, string
from vasishta.config import load
from vasishta.world.databases.mysql.result import read

__all__ = ["port"]

VALUES: list[tuple[str, JsonValue]] = [
    ("9223372036854775807", 9223372036854775807),
    ("CAST(-1 AS SIGNED)", -1),
    ("TRUE", 1),
    ("0.1e0", 0.1),
    ("CAST(0.1 AS FLOAT)", 0.1),
    ("12345678901234567890.10", "12345678901234567890.10"),
    ("NULL", None),
    ("'é'", "é"),
    ("DATE '2026-01-31'", "2026-01-31"),
    ("TIMESTAMP '2026-01-31 10:00:00.5'", "2026-01-31 10:00:00.5"),
    ("TIME '-838:59:59'", "-838:59:59"),
    ("x'00ff'", "AP8="),
    (
        'CAST(\'{"a": [1.5, null], "b": 12345678901234567890}\' AS JSON)',
        {"a": [1.5, None], "b": 12345678901234567890},
    ),
    ("CAST('[0.1, \"x\"]' AS JSON)", [0.1, "x"]),
]


async def test_each_type_comes_back_exact(port: int, folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    for written, value in VALUES:
        response = read(await run(f"SELECT {written}", given=string(port)), config, sys.maxsize)
        assert response.rows == [[value]], written
        assert json.loads(response.model_dump_json())["rows"] == [[value]]


async def test_long_bytes_and_an_answer_too_big_are_files(port: int, folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    long = read(
        await run("SELECT CONCAT(x'ff', REPEAT('a', 100))", given=string(port)), config, sys.maxsize
    )
    assert long.rows is not None
    kept = long.rows[0][0]
    assert isinstance(kept, dict)
    assert "base64" not in kept
    many = read(await run("SELECT REPEAT('a', 200)", given=string(port)), config, 100)
    assert (many.rows, many.columns) == (None, ["REPEAT('a', 200)"])
    assert many.file is not None


async def test_a_change_has_no_rows_and_counts_what_it_touched(port: int, folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    response = read(await run("DO 1", given=string(port)), config, sys.maxsize)
    assert (response.columns, response.rows, response.rowcount) == (None, None, 0)
