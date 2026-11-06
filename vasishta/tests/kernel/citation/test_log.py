"""The two logs: what a search showed, each cited document's use and the judge's word on it."""

import asyncio
import logging
from pathlib import Path
from uuid import uuid4

import pytest

from tests.conftest import Connection
from tests.world.fakes import (
    OTHER,
    USER,
    Receive,
    Scope,
    Send,
    Transaction,
    body_of,
    host_for,
    reply,
)
from vasishta.agent.providers.langchain.citations import Citations, Crossing
from vasishta.host import Host
from vasishta.kernel.citation.check import Document
from vasishta.kernel.citation.impressions import Impression
from vasishta.kernel.citation.judge import UNJUDGED, Judgment
from vasishta.kernel.citation.log import Click
from vasishta.pointers import shown
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.search.call import Standing

ORDERS = Document(id=uuid4(), service="vendor", key="GET /orders", content="{}", hitl=False)
REFUNDS = Document(id=uuid4(), service="vendor", key="POST /refunds", content="{}", hitl=True)
PAGE = [("vendor", "GET /orders", 1, 0.5), ("vendor", "POST /refunds", 2, 0.4)]


async def app(scope: Scope, receive: Receive, send: Send) -> None:
    del scope
    await body_of(receive)
    await reply(send, 200, b"application/json", b"{}")


async def failing() -> None:
    message = "the log write failed"
    raise RuntimeError(message)


@pytest.fixture
def host(encryption: Encryption, folder: Path) -> Host:
    return host_for(app, encryption, files=folder)


def crossed(call_id: str, tool: str, went: dict[str, object]) -> Crossing:
    return Crossing(user_id=USER, chat_id="k1", call_id=call_id, reply="", tool=tool, went=went)


async def test_a_call_that_did_not_run_leaves_no_click_and_one_that_answered_does(
    host: Host, connection: Connection
) -> None:
    citations = Citations(host, Transaction(connection).connections)
    refused = crossed("c9", "rest", {"outcome": "credential_missing", "status": None})
    await citations.logged(refused, [], [ORDERS], UNJUDGED)
    assert await Click.of(connection, "k1") == []
    ran = crossed("c9", "rest", {"outcome": "200", "status": 200})
    await citations.logged(ran, [], [ORDERS], UNJUDGED)
    heard_back = crossed("c8", "webhook", {"outcome": "answered", "status": None})
    await citations.logged(heard_back, [], [ORDERS], UNJUDGED)
    rows = await Click.of(connection, "k1")
    assert [(r.call_id, r.tool, r.status) for r in rows] == [
        ("c9", "rest", 200),
        ("c8", "webhook", None),
    ]


async def test_each_cited_document_gets_the_judges_word_on_it(
    host: Host, connection: Connection
) -> None:
    citations = Citations(host, Transaction(connection).connections)
    words = {
        shown("document", ORDERS.id): {
            "support": "supports",
            "probability": 0.9,
            "arguments_follow": 0.8,
        },
        shown("document", REFUNDS.id): {
            "support": "does_not",
            "probability": 0.7,
            "arguments_follow": 0.1,
        },
    }
    judged = Judgment.model_validate(
        {"support": "does_not", "probability": 0.7, "arguments_follow": 0.1, "documents": words}
    )
    ran = crossed("c1", "rest", {"outcome": "200", "status": 200})
    await citations.logged(ran, [], [ORDERS, REFUNDS], judged)
    rows = await Click.of(connection, "k1")
    assert [(r.key, r.support, r.probability) for r in rows] == [
        ("GET /orders", "supports", 0.9),
        ("POST /refunds", "does_not", 0.7),
    ]


async def test_standings_count_each_chat_once_and_only_a_use_that_held_up(
    connection: Connection,
) -> None:
    await Impression.write(connection, USER, "k1", "s1", "orders", "dense", PAGE)
    await Impression.write(connection, USER, "k1", "s2", "orders again", "dense", PAGE)
    await Impression.write(connection, USER, "k2", "s3", "refunds", "dense", PAGE[1:])
    await Impression.write(connection, OTHER, "o1", "s4", "orders", "dense", PAGE)
    good = ([ORDERS], UNJUDGED, 200)
    await Click.write(connection, USER, "k1", "c1", "rest", good)
    await Click.write(connection, USER, "k1", "c2", "rest", good)
    await Click.write(connection, USER, "k3", "c3", "rest", good)
    await Click.write(connection, USER, "k2", "c4", "rest", ([REFUNDS], UNJUDGED, 500))
    said_no = Judgment(support="does_not", probability=0.9, arguments_follow=0.1)
    await Click.write(connection, USER, "k2", "c5", "rest", ([REFUNDS], said_no, 200))
    await Click.write(connection, OTHER, "o1", "c6", "rest", good)
    assert await Click.standings(connection, USER) == {
        ("vendor", "GET /orders"): Standing(shown=1, used=2),
        ("vendor", "POST /refunds"): Standing(shown=2, used=0),
    }
    assert await Click.standings(connection, OTHER) == {
        ("vendor", "GET /orders"): Standing(shown=1, used=1),
        ("vendor", "POST /refunds"): Standing(shown=1, used=0),
    }
    latest = await Impression.latest(connection, "k2", [("vendor", "POST /refunds")])
    assert latest == {("vendor", "POST /refunds"): ("s3", 2)}
    assert await Impression.latest(connection, "k3", [("vendor", "GET /orders")]) == {}


async def test_work_left_for_later_that_fails_is_said_in_the_log(
    host: Host, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.ERROR, logger="vasishta.host"):
        host.later(failing())
        await asyncio.gather(*host.tasks, return_exceptions=True)
        await asyncio.sleep(0)
    assert not host.tasks
    assert "work left for later failed" in caplog.text
    assert "the log write failed" in caplog.text
