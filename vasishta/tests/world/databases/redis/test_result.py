"""A reply as JSON: text as text, other bytes as base64 or a file, and a long answer as a file."""

import json
import math
import sys
from pathlib import Path

from vasishta.config import load
from vasishta.world.databases.redis.result import INLINE_BYTES, read
from vasishta.world.databases.redis.send import Failure, Sent


def test_each_value_comes_back_as_json_takes_it(folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    reply = [b"h\xc3\xa9llo", b"\xff\x00", None, 7, True, 1.5, math.inf, {b"title": b"milk", 3: 4}]
    response = read(Sent(reply=reply), config, sys.maxsize)
    shown = ["héllo", "/wA=", None, 7, True, 1.5, "inf", {"title": "milk", "3": 4}]
    assert response.reply == shown
    assert json.loads(response.model_dump_json())["reply"] == shown


def test_long_bytes_that_are_not_text_are_kept_as_a_file(folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    raw = b"\xff" * (INLINE_BYTES + 1)
    response = read(Sent(reply=raw), config, sys.maxsize)
    assert isinstance(response.reply, dict)
    kept = folder / Path(str(response.reply["path"])).name
    assert kept.read_bytes() == raw


def test_an_answer_too_long_is_a_file_and_an_error_stays_beside_it(folder: Path) -> None:
    config = load().model_copy(update={"files": folder})
    reply = [b"x" * 100 for _ in range(10)]
    response = read(Sent(reply=reply), config, 500)
    assert (response.reply, response.ended) == (None, "closed")
    assert response.file is not None
    kept = folder / Path(response.file.path).name
    assert json.loads(kept.read_text()) == ["x" * 100] * 10
    failed = read(Sent(error=Failure(kind="WRONGTYPE", message="no")), config, 500)
    assert (failed.reply, failed.error) == (None, Failure(kind="WRONGTYPE", message="no"))
