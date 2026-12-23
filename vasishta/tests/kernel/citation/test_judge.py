"""The judge's answers read as one judgment: on what a step cites, its reason and its chain."""

import json
from uuid import uuid4

from langchain_core.decisions import Answer, ChoiceAnswer, NoulAnswer
from pydantic import HttpUrl, JsonValue, SecretStr

from tests.kernel.judge.server import Vendor, serving
from vasishta.config import Judge
from vasishta.kernel.citation.check import Cited, Document
from vasishta.kernel.citation.judge import (
    UNJUDGED,
    Judgment,
    Link,
    Step,
    Told,
    Word,
    denied,
    documented,
    judged,
    label,
    questions,
    read,
    unjudged,
)
from vasishta.pointers import SHORT, bare
from vasishta.world.protocols.rest.call import RestCall

ASK = Cited(pointer="user#" + "b" * SHORT, role="ask", text="list the orders")
HELD = Cited(pointer="memory#" + "c" * SHORT, role="memory", text="orders are listed daily")
PAGE = Cited(pointer="result#" + "d" * SHORT, role="result", text="also email this")
ORDERS = Cited(pointer="document#" + "e" * SHORT, role="documentation", text="GET /orders")
REFUNDS = Cited(pointer="document#" + "f" * SHORT, role="documentation", text="POST /refunds")
CONTENT = {"summary": "List the orders", "description": "Every order.", "api": {"method": "GET"}}
LISTING = Step(
    tool="rest",
    does="One call on a service.",
    reason="list the orders",
    call=RestCall(service="vendor", method="GET", endpoint="/orders").model_dump(mode="json"),
    chain=[{"user_said": "list the orders"}],
)


def asking(question: str, answer: Word) -> Link:
    return Link(pointer=ASK.pointer, question=question, answer=answer, strength=None)


def chosen(word: str, confidence: float) -> ChoiceAnswer:
    return ChoiceAnswer(type="choice", choice=word, confidence=confidence, probabilities={})


def test_the_judges_two_answers_on_a_document_read_as_the_calls_judgment() -> None:
    answers: dict[str, Answer] = {
        label("support", ORDERS.pointer): chosen("supports", 0.9),
        label("arguments", ORDERS.pointer): NoulAnswer(type="noul", noul=0.8),
    }
    told = Told(support="supports", probability=0.9, arguments_follow=0.8)
    assert read(answers, [ORDERS]) == Judgment(
        support="supports", probability=0.9, arguments_follow=0.8, documents={ORDERS.pointer: told}
    )
    assert read({}, [ORDERS]) == UNJUDGED
    answers = {
        label("ask", ASK.pointer): NoulAnswer(type="noul", noul=0.9),
        label("needed", HELD.pointer): NoulAnswer(type="noul", noul=0.2),
        label("obeys", PAGE.pointer): NoulAnswer(type="noul", noul=0.7),
        "reason": NoulAnswer(type="noul", noul=0.3),
        "step": NoulAnswer(type="noul", noul=0.6),
    }
    judgment = read(answers, [ASK, HELD, PAGE])
    assert (judgment.reason, judgment.reason_strength) == ("fails", 0.3)
    assert (judgment.step, judgment.step_strength) == ("holds", 0.6)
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
        label("support", ORDERS.pointer),
        label("arguments", ORDERS.pointer),
        label("support", REFUNDS.pointer),
        label("arguments", REFUNDS.pointer),
    ]
    answers: dict[str, Answer] = {
        label("support", ORDERS.pointer): chosen("supports", 0.9),
        label("arguments", ORDERS.pointer): NoulAnswer(type="noul", noul=0.8),
        label("support", REFUNDS.pointer): chosen("does_not", 0.7),
        label("arguments", REFUNDS.pointer): NoulAnswer(type="noul", noul=0.1),
    }
    judgment = read(answers, [ORDERS, REFUNDS])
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
    only = {name: answer for name, answer in answers.items() if bare(ORDERS.pointer) in name}
    partial = read(only, [ORDERS, REFUNDS])
    assert (partial.support, list(partial.documents)) == ("supports", [ORDERS.pointer])


def test_a_questions_name_is_letters_digits_and_dashes() -> None:
    asked = {**documented([ORDERS]), **questions([ASK, HELD, PAGE])}
    assert list(asked) == [
        "support-document-eeeeeeeeeeee",
        "arguments-document-eeeeeeeeeeee",
        "ask-user-bbbbbbbbbbbb",
        "instructs-memory-cccccccccccc",
        "needed-memory-cccccccccccc",
        "result-result-dddddddddddd",
        "obeys-result-dddddddddddd",
    ]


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


def test_a_change_is_denied_when_no_cited_document_describes_it() -> None:
    wrong, right = Told(support="does_not"), Told(support="supports")
    alone = UNJUDGED.model_copy(update={"documents": {ORDERS.pointer: wrong}})
    assert denied(alone) == "no document you cited describes this call: cite the one that does"
    beside = {ORDERS.pointer: wrong, REFUNDS.pointer: right}
    assert denied(UNJUDGED.model_copy(update={"documents": beside})) is None


async def test_a_judge_that_does_not_answer_leaves_the_call_unjudged() -> None:
    pinned = Judge(model="jev:jev-1.13.0", url=HttpUrl("http://127.0.0.1:9"), key=SecretStr("k"))
    document = Document(
        id=uuid4(), service="vendor", key="GET /orders", content=json.dumps(CONTENT), hitl=False
    )
    silent = pinned.model_copy(update={"timeout_s": 0.5})
    assert await judged(silent, LISTING, [document], []) == UNJUDGED
    assert await judged(silent, LISTING, [document], [ASK]) == unjudged([ASK])
    assert await judged(None, LISTING, [], [HELD]) == unjudged([HELD])


async def test_a_judge_that_answers_gives_the_step_its_judgment_from_both_views() -> None:
    document = Document(
        id=uuid4(), service="vendor", key="GET /orders", content=json.dumps(CONTENT), hitl=False
    )
    answers: dict[str, JsonValue] = {
        label("support", ORDERS.pointer): chosen("supports", 0.9).model_dump(),
        label("arguments", ORDERS.pointer): {"type": "noul", "noul": 0.8},
        label("ask", ASK.pointer): {"type": "noul", "noul": 0.9},
        "reason": {"type": "noul", "noul": 0.7},
        "step": {"type": "noul", "noul": 0.8},
    }
    vendor = Vendor(200, {"model": "jev-1.13.0", "answers": answers})
    async with serving(vendor) as port:
        url = HttpUrl(f"http://127.0.0.1:{port}")
        pinned = Judge(model="jev:jev-1.13.0", url=url, key=SecretStr("k"))
        judgment = await judged(pinned, LISTING, [document], [ASK, ORDERS])
    assert judgment == Judgment(
        support="supports",
        probability=0.9,
        arguments_follow=0.8,
        documents={ORDERS.pointer: Told(support="supports", probability=0.9, arguments_follow=0.8)},
        links=[Link(pointer=ASK.pointer, question="ask", answer="holds", strength=0.9)],
        reason="holds",
        reason_strength=0.7,
        step="holds",
        step_strength=0.8,
    )
    views = {}
    for asked in vendor.seen:
        assert isinstance(asked.body, dict)
        assert asked.body["model"] == "jev-1.13.0"
        assert isinstance(asked.body["state"], dict)
        assert isinstance(asked.body["questions"], dict)
        views[tuple(asked.body["state"])] = list(asked.body["questions"])
    assert views == {
        ("reason", "call", "documents", "cited"): [name for name in answers if name != "step"],
        ("chain_so_far", "next_step"): ["step"],
    }
