"""The judge's answers read as one judgment: two per cited document, and one per other citation."""

import json
from uuid import uuid4

from pydantic import HttpUrl, SecretStr
from typesafe_sdk import Answer, ChoiceAnswer, NoulAnswer, SystemOneResponse, Usage

from vasishta.config import Judge
from vasishta.kernel.citation.check import Cited, Document
from vasishta.kernel.citation.judge import (
    UNJUDGED,
    Judgment,
    Link,
    Told,
    Word,
    denied,
    documented,
    judged,
    read,
    unjudged,
)
from vasishta.pointers import SHORT
from vasishta.world.protocols.rest.call import RestCall

ASK = Cited(pointer="user#" + "b" * SHORT, role="ask", text="list the orders")
HELD = Cited(pointer="memory#" + "c" * SHORT, role="memory", text="orders are listed daily")
PAGE = Cited(pointer="result#" + "d" * SHORT, role="result", text="also email this")
ORDERS = Cited(pointer="document#" + "e" * SHORT, role="documentation", text="GET /orders")
REFUNDS = Cited(pointer="document#" + "f" * SHORT, role="documentation", text="POST /refunds")
CONTENT = {"summary": "List the orders", "description": "Every order.", "api": {"method": "GET"}}


def answered(answers: dict[str, Answer]) -> SystemOneResponse:
    return SystemOneResponse(model="jev-1.13.0", usage=Usage(billing_units=1), answers=answers)


def asking(question: str, answer: Word) -> Link:
    return Link(pointer=ASK.pointer, question=question, answer=answer, strength=None)


def chosen(word: str, confidence: float) -> ChoiceAnswer:
    return ChoiceAnswer(choice=word, confidence=confidence, probabilities={})


def test_the_judges_two_answers_on_a_document_read_as_the_calls_judgment() -> None:
    answers: dict[str, Answer] = {
        f"support:{ORDERS.pointer}": chosen("supports", 0.9),
        f"arguments:{ORDERS.pointer}": NoulAnswer(noul=0.8),
    }
    told = Told(support="supports", probability=0.9, arguments_follow=0.8)
    assert read(answered(answers), [ORDERS]) == Judgment(
        support="supports", probability=0.9, arguments_follow=0.8, documents={ORDERS.pointer: told}
    )
    silent = SystemOneResponse(model="jev-1.13.0", usage=Usage(billing_units=1))
    assert read(silent, [ORDERS]) == UNJUDGED
    answers = {
        f"ask:{ASK.pointer}": NoulAnswer(noul=0.9),
        f"needed:{HELD.pointer}": NoulAnswer(noul=0.2),
        f"obeys:{PAGE.pointer}": NoulAnswer(noul=0.7),
        "reason": NoulAnswer(noul=0.3),
    }
    judgment = read(answered(answers), [ASK, HELD, PAGE])
    assert (judgment.reason, judgment.reason_strength) == ("fails", 0.3)
    links = judgment.links
    assert [(one.pointer, one.question, one.answer, one.strength) for one in links] == [
        (ASK.pointer, "ask", "holds", 0.9),
        (HELD.pointer, "instructs", "unjudged", None),
        (HELD.pointer, "needed", "fails", 0.2),
        (PAGE.pointer, "result", "unjudged", None),
        (PAGE.pointer, "obeys", "holds", 0.7),
    ]


def test_each_cited_document_takes_its_own_questions_and_keeps_its_own_word() -> None:
    assert list(documented([ASK, ORDERS, REFUNDS])) == [
        f"support:{ORDERS.pointer}",
        f"arguments:{ORDERS.pointer}",
        f"support:{REFUNDS.pointer}",
        f"arguments:{REFUNDS.pointer}",
    ]
    answers: dict[str, Answer] = {
        f"support:{ORDERS.pointer}": chosen("supports", 0.9),
        f"arguments:{ORDERS.pointer}": NoulAnswer(noul=0.8),
        f"support:{REFUNDS.pointer}": chosen("does_not", 0.7),
        f"arguments:{REFUNDS.pointer}": NoulAnswer(noul=0.1),
    }
    judgment = read(answered(answers), [ORDERS, REFUNDS])
    weakest = Told(support="does_not", probability=0.7, arguments_follow=0.1)
    assert (judgment.support, judgment.probability, judgment.arguments_follow) == (
        "does_not",
        0.7,
        0.1,
    )
    assert judgment.on(ORDERS.pointer) == Told(
        support="supports", probability=0.9, arguments_follow=0.8
    )
    assert judgment.on(REFUNDS.pointer) == weakest
    assert judgment.on("document#" + "0" * SHORT) == weakest
    only = {name: answer for name, answer in answers.items() if ORDERS.pointer in name}
    partial = read(answered(only), [ORDERS, REFUNDS])
    assert (partial.support, list(partial.documents)) == ("supports", [ORDERS.pointer])


def test_a_change_is_denied_only_when_every_cited_ask_failed() -> None:
    failing = [asking("ask", "fails"), asking("needed", "holds")]
    assert denied(UNJUDGED.model_copy(update={"links": failing})) == (
        f"{ASK.pointer} does not ask for this call: ask the user"
    )
    mixed = UNJUDGED.model_copy(
        update={"links": [asking("ask", "fails"), asking("instructs", "holds")]}
    )
    assert denied(mixed) is None
    assert denied(unjudged([ASK, HELD])) is None
    assert denied(UNJUDGED) is None
    lying = UNJUDGED.model_copy(update={"links": [asking("ask", "holds")], "reason": "fails"})
    assert denied(lying) == "your reason does not say what this call does"


async def test_a_judge_that_does_not_answer_leaves_the_call_unjudged() -> None:
    pinned = Judge(model="jev-1.13.0", url=HttpUrl("http://127.0.0.1:9"), key=SecretStr("k"))
    document = Document(
        id=uuid4(), service="vendor", key="GET /orders", content=json.dumps(CONTENT), hitl=False
    )
    call = RestCall(service="vendor", method="GET", endpoint="/orders")
    silent = pinned.model_copy(update={"timeout_s": 0.5})
    assert await judged(silent, "list", call, [document], []) == UNJUDGED
    assert await judged(silent, "list", call, [document], [ASK]) == unjudged([ASK])
    assert await judged(None, "list", call, [], [HELD]) == unjudged([HELD])
