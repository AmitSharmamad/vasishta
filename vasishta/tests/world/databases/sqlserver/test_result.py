"""Values out of SQL Server as JSON: the type each takes, and nothing of it lost."""

import json
import sys
from pathlib import Path

from pydantic import JsonValue

from tests.world.databases.sqlserver.server import port, run
from vasishta.config import load
from vasishta.world.databases.sqlserver.result import read
from vasishta.world.sandbox.files import located

__all__ = ["port"]

VALUES: list[tuple[str, JsonValue]] = [
    ("CAST(9223372036854775807 AS bigint)", 9223372036854775807),
    ("CAST(0.1 AS float)", 0.1),
    ("CAST(1 AS bit)", True),
    ("NULL", None),
    ("CAST(1.10 AS decimal(10, 2))", 1.1),
    ("CAST(12345678901234567890.10 AS decimal(38, 2))", "12345678901234567890.10"),
    ("CAST(19.99 AS money)", 19.99),
    ("CAST('2026-01-31' AS date)", "2026-01-31"),
    ("CAST('2026-01-31T10:00:00.5' AS datetime2)", "2026-01-31T10:00:00.500000"),
    ("CAST('10:00:01' AS time(0))", "10:00:01"),
    (
        "CAST('6F2D0C1E-0000-4000-8000-000000000001' AS uniqueidentifier)",
        "6F2D0C1E-0000-4000-8000-000000000001",
    ),
    ("N'hé'", "hé"),
    ("0x00FF", "AP8="),
]


async def test_each_type_comes_back_exact(port: int, folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    for written, value in VALUES:
        response = read(await run(port, f"SELECT {written}"), config, sys.maxsize)
        assert response.rows == [[value]], written
        assert json.loads(response.model_dump_json())["rows"] == [[value]]


async def test_long_bytes_and_a_long_answer_are_kept_as_files(port: int, folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    long = read(
        await run(port, "SELECT CAST(REPLICATE('a', 100) AS varbinary(100))"), config, sys.maxsize
    )
    assert long.rows is not None
    (kept,) = long.rows[0]
    assert isinstance(kept, dict)
    assert kept["bytes"] == 100
    many = read(await run(port, "SELECT value FROM GENERATE_SERIES(1, 1000)"), config, 100)
    assert (many.rows, many.columns) == (None, ["value"])
    assert many.file is not None
    whole = json.loads(located(config, many.file.path).read_text())
    assert whole["rows"][-1] == [1000]
