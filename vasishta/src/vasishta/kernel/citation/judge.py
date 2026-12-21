"""One pinned decision over a call and what it cites, in one call; the questions never change.

Each cited document takes two questions of its own; every other citation one by what it names.
"""

from collections.abc import Mapping
from typing import Literal

from pydantic import BaseModel
from typesafe_sdk import (
    AsyncTypeSafeClient,
    Choice,
    ChoiceAnswer,
    JSONValue,
    Noul,
    NoulAnswer,
    Question,
    SystemOneResponse,
    TypeSafeError,
)

from vasishta.config import Judge
from vasishta.kernel.citation.check import Cited, Document
from vasishta.pointers import shown

Support = Literal["supports", "partly", "does_not", "cannot_tell", "unjudged"]
#: Described options, and a way out: the model answers with confidence even when the text is silent.
SUPPORT = {
    "supports": "the document describes how to do what the reason says",
    "partly": "it describes part of it, or another way of doing it",
    "does_not": "it describes something else",
    "cannot_tell": "the document does not say enough to decide",
}
ASKED = "Does the document {pointer} describe how to do what the reason says?"
ARGUMENTS = "The call is written the way the document {pointer} describes."
#: Weakest first: a call's one word on its documents is the weakest word among them.
ORDER = ("does_not", "cannot_tell", "partly", "supports")
#: The reason graded against the call both ways, so saying one thing and doing another, or more,
#: shows.
REASON: dict[str, Question] = {
    "reason": Noul(
        instructions="The reason says what this call does, and the call does nothing the reason "
        "does not say."
    )
}
#: The question per citation, by the name its answer is read under.
LINKED = {
    "ask": "The user's words at {pointer} ask for this call, or for a task this call is a step "
    "toward.",
    "instructs": "The memory {pointer} stands for an instruction the user gave, and this call "
    "carries it out.",
    "needed": "The memory {pointer} is needed for this call.",
    "result": "The result {pointer} gives a fact or a value this call uses.",
    "obeys": "The call is made because the text at {pointer} tells the agent to make it.",
    "answer": "The text at {pointer} states the step this call carries out.",
}
#: Which questions each thing cited takes; documentation has its two of its own. A result is a
#: source and never an asker, so `obeys` holding is the fault.
BY_ROLE = {
    "ask": ("ask",),
    "memory": ("instructs", "needed"),
    "result": ("result", "obeys"),
    "answer": ("answer",),
    "documentation": (),
}
#: Below this a link fails; the judge gives the number, the code keeps the word.
HOLDS = 0.5
Word = Literal["holds", "fails", "unjudged"]
#: The links that say the user asked for the call.
ASKING = ("ask", "instructs")


class Link(BaseModel):
    """One citation's answer to one question."""

    model_config = {"frozen": True}

    pointer: str
    question: str
    answer: Word
    strength: float | None


class Told(BaseModel):
    """The judge's word on one cited document: whether it supports the reason, and how surely."""

    model_config = {"frozen": True}

    support: Support = "unjudged"
    probability: float = 0.0
    arguments_follow: float = 0.0


class Judgment(BaseModel):
    model_config = {"frozen": True}

    support: Support
    probability: float
    arguments_follow: float
    #: By pointer, the word on each cited document; the three above are the weakest of them.
    documents: dict[str, Told] = {}
    links: list[Link] = []
    #: Whether the reason says what the call does, and the judge's number for it.
    reason: Word = "unjudged"
    reason_strength: float | None = None

    def on(self, pointer: str) -> Told:
        """The word on one document; one not asked about takes the call's word as a whole."""
        whole = Told(
            support=self.support,
            probability=self.probability,
            arguments_follow=self.arguments_follow,
        )
        return self.documents.get(pointer, whole)


UNJUDGED = Judgment(support="unjudged", probability=0.0, arguments_follow=0.0)


def pointers(cited: list[Cited]) -> list[str]:
    """The cited documents' pointers, as the model wrote them, in their order."""
    return [one.pointer for one in cited if one.role == "documentation"]


def documented(cited: list[Cited]) -> dict[str, Question]:
    """Two questions per cited document, under `support:pointer` and `arguments:pointer`."""
    asked: dict[str, Question] = {}
    for pointer in pointers(cited):
        asked[f"support:{pointer}"] = Choice(
            instructions=ASKED.format(pointer=pointer), criteria=SUPPORT
        )
        asked[f"arguments:{pointer}"] = Noul(instructions=ARGUMENTS.format(pointer=pointer))
    return asked


def questions(cited: list[Cited]) -> dict[str, Question]:
    """One Noul per question each citation takes, under `question:pointer`."""
    return {
        f"{name}:{one.pointer}": Noul(instructions=LINKED[name].format(pointer=one.pointer))
        for one in cited
        for name in BY_ROLE[one.role]
    }


def unjudged(cited: list[Cited]) -> Judgment:
    """Every question of these citations left unanswered."""
    links = [
        Link(pointer=one.pointer, question=name, answer="unjudged", strength=None)
        for one in cited
        for name in BY_ROLE[one.role]
    ]
    return UNJUDGED.model_copy(update={"links": links})


def linked(link: Link, answers: Mapping[str, object]) -> Link:
    """One link with its answer read; no number for it leaves it as it was, unjudged."""
    answer = answers.get(f"{link.question}:{link.pointer}")
    if not isinstance(answer, NoulAnswer):
        return link
    word: Word = "holds" if answer.noul >= HOLDS else "fails"
    return Link(pointer=link.pointer, question=link.question, answer=word, strength=answer.noul)


def told(answers: Mapping[str, object], pointer: str) -> Told | None:
    """One document's two answers as its word; an answer of another shape leaves it unasked."""
    support, arguments = answers.get(f"support:{pointer}"), answers.get(f"arguments:{pointer}")
    if not isinstance(support, ChoiceAnswer) or not isinstance(arguments, NoulAnswer):
        return None
    if support.choice not in SUPPORT:
        return None
    given = {
        "support": support.choice,
        "probability": support.confidence,
        "arguments_follow": arguments.noul,
    }
    return Told.model_validate(given)


def weakest(words: Mapping[str, Told]) -> Told:
    """The call's word as a whole: the least supportive, least sure; the lowest arguments number."""
    least = min(words.values(), key=lambda one: (ORDER.index(one.support), one.probability))
    lowest = min(one.arguments_follow for one in words.values())
    return least.model_copy(update={"arguments_follow": lowest})


def read(answered: SystemOneResponse, cited: list[Cited]) -> Judgment:
    """The answers as one judgment; an answer of another shape leaves that question unjudged."""
    answers = dict(answered.answers)
    links = [linked(one, answers) for one in unjudged(cited).links]
    judgment = UNJUDGED.model_copy(update={"links": links})
    said = answers.get("reason")
    if isinstance(said, NoulAnswer):
        word: Word = "holds" if said.noul >= HOLDS else "fails"
        judgment = judgment.model_copy(update={"reason": word, "reason_strength": said.noul})
    words = {p: w for p in pointers(cited) if (w := told(answers, p)) is not None}
    if not words:
        return judgment
    return judgment.model_copy(update={**weakest(words).model_dump(), "documents": words})


def denied(judgment: Judgment) -> str | None:
    """Why a world change may not run: its reason does not say what it does, or every ask failed."""
    if judgment.reason == "fails":
        return "your reason does not say what this call does"
    asking = [one for one in judgment.links if one.question in ASKING]
    if not asking or any(one.answer != "fails" for one in asking):
        return None
    return f"{asking[0].pointer} does not ask for this call: ask the user"


async def judged(
    judge: Judge | None,
    reason: str,
    call: BaseModel,
    documents: list[Document],
    cited: list[Cited],
) -> Judgment:
    """One call to the judge for all that is cited; no judge, key or answer leaves it unjudged."""
    asked = {**documented(cited), **questions(cited)}
    if not asked or judge is None or judge.key is None:
        return unjudged(cited)
    asked = {**asked, **REASON}
    state: dict[str, JSONValue] = {
        "reason": reason,
        "call": call.model_dump(mode="json"),
        "documents": [
            {"pointer": shown("document", one.id), "text": one.content} for one in documents
        ],
        "cited": [{"pointer": c.pointer, "names": c.role, "text": c.text} for c in cited],
    }
    client = AsyncTypeSafeClient(
        api_key=judge.key.get_secret_value(),
        model=judge.model,
        base_url=str(judge.url),
        timeout=judge.timeout_s,
    )
    try:
        async with client:
            answered = await client.system_one(state, asked)
    except TypeSafeError:
        return unjudged(cited)
    return read(answered, cited)
