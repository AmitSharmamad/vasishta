"""Every kind of answer: the agent is shown exactly what came, and a long one is a file."""

import json
from itertools import product
from pathlib import Path

import httpx
import pytest
from pydantic import JsonValue

from vasishta.config import Config, load
from vasishta.world.protocols.graphql.result import GraphqlResponse, kept, read
from vasishta.world.protocols.graphql.send import Ended, Sent

GRAPHQL = "application/graphql-response+json"
ERROR: JsonValue = {"message": "no such note", "path": ["note"]}
#: Each entry left out, null, empty, as GraphQL has it, and as it does not.
DATA: list[dict[str, JsonValue]] = [
    {},
    {"data": None},
    {"data": {}},
    {"data": {"note": 1}},
    {"data": {"note": None}},
    {"data": [1]},
    {"data": "odd"},
]
ERRORS: list[dict[str, JsonValue]] = [
    {},
    {"errors": None},
    {"errors": []},
    {"errors": [ERROR]},
    {"errors": "odd"},
]
EXTENSIONS: list[dict[str, JsonValue]] = [{}, {"extensions": None}, {"extensions": {"cost": 3}}]
ANSWERS = [{**data, **errors, **more} for data, errors, more in product(DATA, ERRORS, EXTENSIONS)]
LONG = "x" * 20_000


@pytest.fixture
def config(folder: Path) -> Config:
    return load().model_copy(update={"files": folder})


def came(
    config: Config, text: str, kind: str = GRAPHQL, ended: Ended = "closed"
) -> GraphqlResponse:
    request = httpx.Request("POST", "https://notes.example.test/graphql")
    response = httpx.Response(200, headers={"content-type": kind}, request=request)
    return read(Sent(response, text.encode(), ended, 1), [], config, config.response_chars)


def shown(response: GraphqlResponse) -> dict[str, JsonValue]:
    """The answer as the agent reads it, without what the tool says of the call."""
    whole: dict[str, JsonValue] = json.loads(response.model_dump_json())
    told = {"status", "reason", "elapsed_ms", "headers", "ended"}
    return {name: value for name, value in whole.items() if name not in told}


def filed(config: Config, response: GraphqlResponse) -> str:
    """The text of the file the answer was kept in."""
    assert response.file is not None
    return (config.files / Path(response.file.path).name).read_text()


def test_every_answer_can_be_put_together_again_from_what_is_shown(config: Config) -> None:
    assert len(ANSWERS) == 105
    for answer in ANSWERS:
        entries = shown(came(config, json.dumps(answer)))
        other = entries.pop("body", {})
        assert isinstance(other, dict)
        assert {**entries, **other} == answer


@pytest.mark.parametrize(
    ("answer", "failed"),
    [
        ({"data": {"note": 1}}, False),
        ({"data": {"note": None}}, False),
        ({"data": {"note": 1, "other": None}, "errors": [ERROR]}, False),
        ({"data": {"note": None}, "errors": [ERROR]}, True),
        ({"data": {"notes": {"note": None}}, "errors": [ERROR]}, True),
        ({"data": None, "errors": [ERROR]}, True),
        ({"errors": [ERROR]}, True),
        ({"data": [1]}, True),
        ({}, True),
        ("<p>sign in</p>", True),
    ],
)
def test_a_call_that_brought_no_data_is_logged_as_failed(
    config: Config, answer: JsonValue, *, failed: bool
) -> None:
    assert came(config, json.dumps(answer)).failed is failed


def test_a_long_answer_is_a_file_and_every_error_stays_in_view(config: Config) -> None:
    errors: JsonValue = [{"message": str(n)} for n in range(50)]
    text = json.dumps({"data": {"rows": [LONG]}, "errors": errors}, indent=1)
    long = came(config, text)
    assert filed(config, long) == text
    assert set(shown(long)) == {"errors", "file"}
    assert (long.errors, long.failed) == (errors, False)


def test_errors_too_long_themselves_are_in_the_file_alone(config: Config) -> None:
    text = json.dumps({"errors": [{"message": LONG}]})
    long = came(config, text)
    assert filed(config, long) == text
    assert set(shown(long)) == {"file"}
    assert long.failed


@pytest.mark.parametrize(
    "text",
    [
        "<p>down</p>",
        '{"data": ',
        '{"data": {"a": NaN}}',
        '{"data": {"a": "cut \\ud83d"}}',
        "[" * 999,
    ],
)
def test_a_text_that_is_not_json_is_shown_as_it_came(config: Config, text: str) -> None:
    assert shown(came(config, text)) == {"body": text}


def test_a_long_page_is_a_file_of_its_own_type(config: Config) -> None:
    page = came(config, f"<p>{LONG}</p>", "text/html; charset=utf-8")
    assert filed(config, page) == f"<p>{LONG}</p>"
    assert page.file is not None
    assert page.file.content_type == "text/html"


@pytest.mark.parametrize(("kind", "ended"), [("image/png", "closed"), (GRAPHQL, "deadline")])
def test_bytes_and_a_cut_answer_are_kept_as_a_file(config: Config, kind: str, ended: Ended) -> None:
    part = came(config, '{"data": {"a', kind, ended)
    assert filed(config, part) == '{"data": {"a'
    assert (set(shown(part)), part.ended, part.failed) == ({"file"}, ended, True)


def test_headers_come_by_lowercase_name_and_no_cookie_or_key_is_shown() -> None:
    headers = httpx.Headers(
        [("X-Cost", "1"), ("x-cost", "2"), ("Set-Cookie", "a=b"), ("X-Key", "k1")]
    )
    assert kept(headers, ["k1"]) == {"x-cost": "1, 2"}
