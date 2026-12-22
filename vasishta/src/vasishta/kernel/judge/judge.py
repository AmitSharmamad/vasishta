"""The judge: one pinned decision model, asked typed questions about a state in one call."""

from collections.abc import Mapping

import openai

# Google keeps the error its Decisions call raises in a private module.
from google.genai import _interactions_errors
from langchain_core.decisions import Answer, BaseDecisionModel, Question, State
from langchain_core.exceptions import ModelRefusalError
from langchain_google_genai import GoogleGenAIClassifier
from langchain_openai.decisions import OpenAIClassifier
from langchain_typesafe import TypeSafeClassifier
from langchain_typesafe.client import TypeSafeError
from pydantic import ValidationError

from vasishta.config import Judge

#: The provider a judge's name begins with, and LangChain's decision model for it.
PROVIDERS: dict[str, type[BaseDecisionModel]] = {
    "jev": TypeSafeClassifier,
    "openai": OpenAIClassifier,
    "gemini": GoogleGenAIClassifier,
}


async def judged(
    judge: Judge | None, state: State, questions: Mapping[str, Question]
) -> dict[str, Answer]:
    """The answers by question name; no judge, no key or no answer gives none."""
    if judge is None or judge.key is None:
        return {}
    built = model(judge)
    try:
        answered = await built.ainvoke({"state": state, "questions": questions})
    # Each library's own error, a model's refusal, and an answer Gemini's library cannot read.
    except (
        TypeSafeError,
        openai.APIError,
        _interactions_errors.APIError,
        ModelRefusalError,
        ValidationError,
    ):
        return {}
    return answered.answers


def model(judge: Judge) -> BaseDecisionModel:
    """The decision model the judge's name begins with, at the judge's address when it has one."""
    provider, _, name = judge.model.partition(":")
    given: dict[str, object] = {"model": name, "api_key": judge.key, "timeout": judge.timeout_s}
    if judge.url is not None:
        given["base_url"] = str(judge.url)
    return PROVIDERS[provider].model_validate(given)
