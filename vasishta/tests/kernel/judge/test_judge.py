"""The judge's door: each provider asked over a real socket; none answering gives no answers."""

import pytest
from langchain_core.decisions import Answer, Choice, ChoiceAnswer, Noul, NoulAnswer, Question
from pydantic import JsonValue, SecretStr

from tests.kernel.judge.server import KEY, MODEL, SILENT, Vendor, pinned, serving
from vasishta.config import Judge
from vasishta.kernel.judge.judge import PROVIDERS, judged, model

#: The two providers LangChain marks as in beta say so each time their model is built.
pytestmark = pytest.mark.filterwarnings("ignore::langchain_core._api.LangChainBetaWarning")

ASK = "ask-user-bbbbbbbbbbbb"
SUPPORT = "support-document-eeeeeeeeeeee"
STATE: dict[str, JsonValue] = {"reason": "list the orders", "call": {"endpoint": "/orders"}}
QUESTIONS: dict[str, Question] = {
    ASK: Noul(instructions="The user's words ask for this call."),
    SUPPORT: Choice(
        instructions="Does the document describe how to do what the reason says?",
        criteria={"supports": "it does", "does_not": "it describes something else"},
    ),
}
LIKELY = {"supports": 0.9, "does_not": 0.1}
ANSWERS: dict[str, Answer] = {
    ASK: NoulAnswer(type="noul", noul=0.8),
    SUPPORT: ChoiceAnswer(type="choice", choice="supports", probabilities=LIKELY, confidence=0.9),
}
#: The two answers as Jev and Gemini write them, by question name: the way LangChain holds them.
NAMED: JsonValue = {name: answer.model_dump() for name, answer in ANSWERS.items()}
#: The same two as OpenAI writes them, in a list.
LISTED: JsonValue = [
    {"name": ASK, "type": "predicate", "probability": 0.8},
    {
        "name": SUPPORT,
        "type": "choice",
        "choice": "supports",
        "confidence": 0.9,
        "probabilities": [
            {"value": "supports", "probability": 0.9},
            {"value": "does_not", "probability": 0.1},
        ],
    },
]
ANSWERED: dict[str, JsonValue] = {
    "jev": {"model": MODEL, "answers": NAMED},
    "openai": {"model": MODEL, "answers": LISTED},
    "gemini": {"answers": NAMED},
}
#: Where each provider's model is asked, and the header its key travels in.
ASKED = {
    "jev": ("/v1/systemone", "authorization", f"Bearer {KEY}"),
    "openai": ("/decisions", "authorization", f"Bearer {KEY}"),
    "gemini": ("/v1beta/decisions", "x-goog-api-key", KEY),
}
#: A question the model will not answer, as the two providers that refuse write it.
REFUSED: dict[str, JsonValue] = {
    "openai": {
        "model": MODEL,
        "answers": [{"name": ASK, "type": "refusal"}, {"name": SUPPORT, "type": "refusal"}],
    },
    "gemini": {"answers": {}, "prompt_feedback": {"block_reason": "safety"}},
}


async def test_no_judge_or_no_key_gives_no_answers() -> None:
    assert await judged(None, STATE, QUESTIONS) == {}
    assert await judged(Judge(model=f"jev:{MODEL}"), STATE, QUESTIONS) == {}


@pytest.mark.parametrize("provider", PROVIDERS)
async def test_a_provider_is_asked_once_at_its_own_path_and_answers_by_question_name(
    provider: str,
) -> None:
    vendor = Vendor(200, ANSWERED[provider])
    async with serving(vendor) as port:
        assert await judged(pinned(provider, port), STATE, QUESTIONS) == ANSWERS
    [asked] = vendor.seen
    path, header, key = ASKED[provider]
    assert (asked.path, asked.headers[header]) == (path, key)
    assert isinstance(asked.body, dict)
    assert asked.body["model"] == MODEL


@pytest.mark.parametrize("provider", PROVIDERS)
async def test_a_provider_that_refuses_the_key_answers_oddly_or_is_not_there_gives_no_answers(
    provider: str,
) -> None:
    refusing = Vendor(401, {"error": {"message": "the key is wrong"}})
    async with serving(refusing) as port:
        assert await judged(pinned(provider, port), STATE, QUESTIONS) == {}
    odd = Vendor(200, {"model": MODEL, "answers": {ASK: {"type": "noul", "noul": 7}}})
    async with serving(odd) as port:
        assert await judged(pinned(provider, port), STATE, QUESTIONS) == {}
    assert await judged(pinned(provider, SILENT), STATE, QUESTIONS) == {}


@pytest.mark.parametrize("provider", REFUSED)
async def test_a_model_that_refuses_a_question_gives_no_answers(provider: str) -> None:
    vendor = Vendor(200, REFUSED[provider])
    async with serving(vendor) as port:
        assert await judged(pinned(provider, port), STATE, QUESTIONS) == {}
    assert len(vendor.seen) == 1


@pytest.mark.parametrize("provider", PROVIDERS)
def test_a_judge_with_no_address_is_built_on_its_providers_own(provider: str) -> None:
    built = model(Judge(model=f"{provider}:{MODEL}", key=SecretStr(KEY)))
    assert (type(built), built.model) == (PROVIDERS[provider], MODEL)
