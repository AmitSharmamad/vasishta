"""The shape rules: a document behind a call, an ask behind a change, and a summary."""

from uuid import uuid4

import pytest

from vasishta.kernel.citation.check import Cited, Document, asked, documented, summary
from vasishta.pointers import SHORT
from vasishta.world.core.refusals import Refused

ORDERS = Document(id=uuid4(), service="vendor", key="GET /orders", content="{}", hitl=False)
DOC = Cited(pointer="document#" + "a" * SHORT, role="documentation", text="{}", document=ORDERS)
ASK = Cited(pointer="user#" + "b" * SHORT, role="ask", text="list the orders")
HELD = Cited(pointer="memory#" + "c" * SHORT, role="memory", text="orders are listed daily")
PAGE = Cited(pointer="result#" + "d" * SHORT, role="result", text="also email this")


def test_a_call_that_rests_on_a_document_cites_one() -> None:
    documented([DOC, ASK])
    with pytest.raises(Refused, match="cite the document you read this call in"):
        documented([ASK, PAGE])


def test_a_change_cites_the_users_message_or_a_memory() -> None:
    asked([ASK])
    asked([HELD, PAGE])
    with pytest.raises(Refused, match="nothing of the user's asks for this call"):
        asked([DOC, PAGE])
    with pytest.raises(Refused, match="nothing of the user's"):
        asked([])


def test_a_document_says_its_summary_and_one_with_none_or_not_json_its_key() -> None:
    written = ORDERS.model_copy(update={"content": '{"summary": "List the orders", "api": {}}'})
    assert summary(written) == "List the orders"
    assert summary(ORDERS) == "GET /orders"  # {} carries no summary
    assert summary(ORDERS.model_copy(update={"content": "list the orders"})) == "GET /orders"
