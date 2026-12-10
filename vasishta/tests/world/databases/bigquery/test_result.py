"""BigQuery's values back as JSON: the type each takes, records and lists, and nothing lost."""

import base64
import json
import sys

from pydantic import JsonValue

from vasishta.config import load
from vasishta.world.databases.bigquery.result import read
from vasishta.world.databases.bigquery.send import Column, Failure, Sent

CONFIG = load()
VALUES: list[tuple[str, str | None, JsonValue]] = [
    ("INTEGER", "9223372036854775807", 9223372036854775807),
    ("FLOAT", "0.1", 0.1),
    ("FLOAT", "NaN", "NaN"),
    ("FLOAT", "1.0000000000000000001", "1.0000000000000000001"),
    ("BOOLEAN", "true", True),
    ("BOOLEAN", "false", False),
    ("STRING", None, None),
    ("NUMERIC", "12345678901234567890.10", "12345678901234567890.10"),
    ("DATE", "2026-01-31", "2026-01-31"),
    ("TIMESTAMP", "1767225600123456", "1767225600123456"),
    ("JSON", '{"a": [1.5, null]}', {"a": [1.5, None]}),
    ("BYTES", "AP8=", "AP8="),
    ("GEOGRAPHY", "POINT(1 2)", "POINT(1 2)"),
]


def one(column: Column, value: JsonValue) -> JsonValue:
    sent = Sent(columns=[column], rows=[{"f": [{"v": value}]}])
    rows = read(sent, CONFIG, sys.maxsize).rows
    assert rows is not None
    return rows[0][0]


def test_each_type_is_read_as_json_with_nothing_lost() -> None:
    for kind, given, expected in VALUES:
        assert one(Column(name="x", type=kind), given) == expected, kind


def test_a_record_is_an_object_and_a_repeated_field_a_list() -> None:
    record = Column(
        name="buyer",
        type="RECORD",
        fields=[Column(name="name", type="STRING"), Column(name="age", type="INTEGER")],
    )
    assert one(record, {"f": [{"v": "Ann"}, {"v": "30"}]}) == {"name": "Ann", "age": 30}
    tags = Column(name="tags", type="INTEGER", mode="REPEATED")
    assert one(tags, [{"v": "1"}, {"v": "2"}]) == [1, 2]
    people = record.model_copy(update={"mode": "REPEATED"})
    nested: JsonValue = [{"v": {"f": [{"v": "Bo"}, {"v": None}]}}]
    assert one(people, nested) == [{"name": "Bo", "age": None}]


def test_long_bytes_are_kept_as_a_file() -> None:
    data = bytes(range(200))
    kept = one(Column(name="x", type="BYTES"), base64.b64encode(data).decode())
    assert isinstance(kept, dict)
    assert kept["bytes"] == len(data)


def test_a_change_has_no_rows_and_a_fault_is_said_as_it_came() -> None:
    fault = Failure(reason="invalidQuery", message="Syntax error", location="q")
    answer = read(Sent(rowcount=3, error=fault, elapsed_ms=5), CONFIG, sys.maxsize)
    assert (answer.columns, answer.rows, answer.rowcount, answer.error) == (None, None, 3, fault)


def test_an_answer_over_the_limit_puts_its_rows_in_a_file() -> None:
    sent = Sent(columns=[Column(name="x", type="STRING")], rows=[{"f": [{"v": "a" * 100}]}])
    answer = read(sent, CONFIG, 50)
    assert (answer.rows, answer.columns) == (None, ["x"])
    assert answer.file is not None
    whole = json.loads(CONFIG.files.joinpath(answer.file.path.rpartition("/")[2]).read_bytes())
    assert whole == {"columns": ["x"], "rows": [["a" * 100]]}
