"""What came back as the agent sees it: JSON as JSON, text as text, the rest as a file."""

import json
from pathlib import Path

import pytest

from vasishta.config import Config, load
from vasishta.world.databases.elasticsearch.result import read
from vasishta.world.databases.elasticsearch.send import Ended, Sent

LIMIT = 16_000


@pytest.fixture
def config(folder: Path) -> Config:
    return load().model_copy(update={"files": folder})


def sent(raw: bytes, ended: Ended = "closed", kind: str = "application/json") -> Sent:
    return Sent(200, kind, raw, ended, 7)


def test_a_json_answer_is_its_value_and_an_empty_one_is_none(config: Config) -> None:
    out = read(sent(b'{"took": 1, "hits": []}'), config, LIMIT)
    assert (out.status, out.body, out.elapsed_ms, out.file) == (
        200,
        {"took": 1, "hits": []},
        7,
        None,
    )
    assert read(sent(b""), config, LIMIT).body is None


def test_an_answer_that_is_not_json_is_its_text(config: Config) -> None:
    out = read(sent(b"health status index\ngreen open tasks\n", kind="text/plain"), config, LIMIT)
    assert out.body == "health status index\ngreen open tasks\n"


@pytest.mark.parametrize("kind", ["application/cbor", ""])
def test_an_answer_that_is_not_text_is_a_file_of_its_bytes(config: Config, kind: str) -> None:
    raw = b"\xa1dtook\x01\xff"
    out = read(sent(raw, kind=kind), config, LIMIT)
    assert (out.body, out.ended) == (None, "closed")
    assert out.file is not None
    assert (config.files / Path(out.file.path).name).read_bytes() == raw


def test_an_answer_over_the_limit_is_a_file_of_it_whole(config: Config) -> None:
    raw = json.dumps({"hits": ["x" * 100] * 300}).encode()
    out = read(sent(raw), config, LIMIT)
    assert (out.body, out.ended) == (None, "closed")
    assert out.file is not None
    assert Path(out.file.path).name in {one.name for one in config.files.iterdir()}
    assert (config.files / Path(out.file.path).name).read_bytes() == raw


@pytest.mark.parametrize("ended", ["cap", "deadline", "dropped"])
def test_a_cut_answer_is_a_file_and_says_why(config: Config, ended: Ended) -> None:
    out = read(sent(b'{"hits": ', ended), config, LIMIT)
    assert (out.body, out.ended) == (None, ended)
    assert out.file is not None
    assert out.file.content_type == "application/json"
