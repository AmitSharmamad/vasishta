"""Values into Postgres and back as JSON: the type each takes, and nothing of it lost."""

import json
import sys
from pathlib import Path

from pydantic import JsonValue

from tests.world.databases.postgres.tables import run
from vasishta.config import load
from vasishta.world.databases.postgres.result import read

VALUES: list[tuple[str, JsonValue]] = [
    ("9223372036854775807", 9223372036854775807),
    ("0.1::float8", 0.1),
    ("0.1::float4", 0.1),
    ("'NaN'::float8", "NaN"),
    ("'-Infinity'::float8", "-Infinity"),
    ("true", True),
    ("NULL", None),
    ("12345678901234567890.10::numeric", "12345678901234567890.10"),
    ("'infinity'::date", "infinity"),
    ("'12026-01-31'::date", "12026-01-31"),
    ("'1 day 2 hours'::interval", "1 day 02:00:00"),
    ("int4range(1, 5)", "[1,5)"),
    ("'10.0.0.0/8'::cidr", "10.0.0.0/8"),
    ("'6f2d0c1e-0000-4000-8000-000000000001'::uuid", "6f2d0c1e-0000-4000-8000-000000000001"),
    ("ROW(1, 'a')", "(1,a)"),
    ("ARRAY[1, NULL, 3]", [1, None, 3]),
    ("ARRAY[[1, 2], [3, 4]]", [[1, 2], [3, 4]]),
    ("ARRAY[1.10, 2]", ["1.10", "2"]),
    ("ARRAY['infinity'::date]", ["infinity"]),
    ("'\\x00ff'::bytea", "AP8="),
    (
        """'{"a": [1.5, null], "b": 12345678901234567890}'::jsonb""",
        {"a": [1.5, None], "b": 12345678901234567890},
    ),
    ("'1.00000000000000000001'::jsonb", "1.00000000000000000001"),
    ("""'"\\ud800"'::json""", '"\\ud800"'),
    ("(repeat('[', 1000) || repeat(']', 1000))::json", "[" * 1000 + "]" * 1000),
]


async def test_each_type_comes_back_exact(folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    for written, value in VALUES:
        response = read(await run(f"SELECT {written}"), config, sys.maxsize)
        assert response.rows == [[value]], written
        assert json.loads(response.model_dump_json())["rows"] == [[value]]


async def test_a_value_takes_the_type_of_where_it_stands(folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    words: list[JsonValue] = ["a,b", 'q"\\', "NULL", "", None]
    given: list[tuple[str, JsonValue, JsonValue]] = [
        ("$1::int", 5, 5),
        ("$1::int", "5", 5),
        ("$1::numeric", "1.10", "1.10"),
        ("$1::date", "2026-01-31", "2026-01-31"),
        ("$1::boolean", False, False),
        ("$1::text", "50% of $1; '", "50% of $1; '"),
        ("$1::text", None, None),
        ("$1::text[]", words, words),
        ("$1::int[]", [[1, 2], [3, 4]], [[1, 2], [3, 4]]),
        ("$1::int[]", [], []),
        ("2 = ANY($1)", [1, 2], True),
        ("$1", {"a": ["é", 1.5]}, {"a": ["é", 1.5]}),
        ("$1 -> 'a'", {"a": True}, True),
        ("$1::json", {"a": 1}, {"a": 1}),
        ("$1::jsonb", "[1, 2]", [1, 2]),
        ("$1::jsonb[]", [{"a": 'q"'}], [{"a": 'q"'}]),
    ]
    for asked, value, answer in given:
        response = read(await run(f"SELECT {asked}", value), config, sys.maxsize)
        assert response.rows == [[answer]], (asked, response.error)
