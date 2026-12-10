"""Values out of ClickHouse as JSON: every number exact, and an answer too long kept as a file."""

import json
from pathlib import Path

from pydantic import JsonValue

from tests.world.databases.clickhouse.server import port, run
from vasishta.config import load
from vasishta.world.databases.clickhouse.result import failure, read
from vasishta.world.databases.clickhouse.send import FORMAT, Sent

__all__ = ["port"]

VALUES: list[tuple[str, JsonValue]] = [
    ("toUInt64(18446744073709551615)", 18446744073709551615),
    ("toInt64(-9223372036854775808)", -9223372036854775808),
    ("0.1", 0.1),
    ("toFloat64(nan)", None),
    ("toDecimal128('12345678901234567890.10', 2)", "12345678901234567890.1"),
    ("toDecimal32('1.10', 2)", 1.1),
    ("true", True),
    ("NULL", None),
    ("'a\\0b'", "a\0b"),
    ("unhex('ff')", "�"),
    ("toDate('2026-01-31')", "2026-01-31"),
    ("toDateTime64('2026-01-31 10:00:00.123', 3, 'UTC')", "2026-01-31 10:00:00.123"),
    ("toUUID('6f2d0c1e-0000-4000-8000-000000000001')", "6f2d0c1e-0000-4000-8000-000000000001"),
    ("[1, NULL, 3]", [1, None, 3]),
    ("map('a', 1)", {"a": 1}),
    ("tuple(1, 'a')", [1, "a"]),
]


async def test_each_type_comes_back_exact(port: int) -> None:
    config = load()
    for written, value in VALUES:
        response = read(await run(port, f"SELECT {written}"), config, 10**6)
        assert response.rows == [[value]], (written, response.error)
        assert json.loads(response.model_dump_json())["rows"] == [[value]]


async def test_an_answer_too_long_is_a_file_and_its_columns_stay(port: int, folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    response = read(await run(port, "SELECT number FROM numbers(1000)"), config, 200)
    assert (response.rows, response.columns, response.types) == (None, ["number"], ["UInt64"])
    assert response.file is not None
    kept = json.loads((folder / Path(response.file.path).name).read_text())
    assert kept["rows"] == [[at] for at in range(1000)]
    text = read(await run(port, "SELECT number FROM numbers(1000) FORMAT CSV"), config, 200)
    assert (text.text, text.file is not None) == (None, True)


def test_an_error_in_a_form_of_its_own_is_kept_whole() -> None:
    said = failure(
        209,
        b"Code: 209. DB::Exception: Timeout: connect timed out. (SOCKET_TIMEOUT) (version 25.8)\n",
    )
    assert (said.code, said.message) == (
        209,
        "Code: 209. DB::Exception: Timeout: connect timed out. (SOCKET_TIMEOUT) (version 25.8)",
    )
    plain = failure(502, b"Bad Gateway")
    assert (plain.code, plain.message) == (502, "Bad Gateway")


def test_an_answer_that_is_not_json_comes_back_as_its_text() -> None:
    sent = Sent(form=FORMAT, body=b'["n"]\n["UInt8"]\nnot a row\n')
    response = read(sent, load(), 10**6)
    assert (response.text, response.rows, response.error) == (
        '["n"]\n["UInt8"]\nnot a row\n',
        None,
        None,
    )
