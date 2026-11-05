"""The chat model for a spec: the server's own choice, except a local Ollama model gets a window
large enough for the instructions and the tools, which the server leaves at Ollama's default."""

from typing import Any

from langchain_anthropic import ChatAnthropic
from langchain_core.language_models import BaseChatModel
from langchain_ollama import ChatOllama
from pydantic import SecretStr

from vasishta.agent.providers.langchain.model import model
from vasishta.config import Config

#: Tokens of context a local model is given; the instructions and the tools alone are thousands.
LOCAL_CONTEXT = 16_384
#: The most a local model may write per reply: a call or an answer, never an essay.
LOCAL_REPLY = 1_024


#: What a grader may write per action: the JSON of a dozen answers, with room for its thinking.
GRADER_REPLY = 16_000
#: The beta under which Anthropic runs a request its safety classifiers declined again, on the
#: model it recommends for that kind of refusal, when the request asks `fallbacks: "default"`.
FALLBACK_BETA = "server-side-fallback-2026-07-01"


def chat(
    config: Config,
    spec: str | None = None,
    *,
    json_mode: bool = False,
    effort: str | None = None,
    fallback: bool = False,
) -> BaseChatModel:
    """The model for a spec, built as the server builds it. Three exceptions, all for the harness:
    json_mode makes a local model answer with one JSON object; effort, for a grader on an
    Anthropic model, sets its reasoning depth with adaptive thinking; and fallback, for a grader
    on an Anthropic model, has the provider run a request it declined again on its fallback
    model, the reply naming the model that wrote it. The agent arms never pass any of them, so
    an agent runs exactly as the server runs it."""
    name = spec or config.model
    # `<provider>:<model>@<effort>` names an Anthropic model at that effort, for an agent arm or a
    # grader alike; the server never sets one, so an arm without it runs exactly as the server runs.
    name, _, named_effort = name.partition("@")
    effort = effort or (named_effort or None)
    provider, _, model_name = name.partition(":")
    if fallback and provider != "anthropic":
        message = f"fallback is Anthropic's, and {name} is not an Anthropic model"
        raise ValueError(message)
    if provider == "anthropic" and (effort is not None or fallback):
        extra: dict[str, Any] = {}
        if effort is not None:
            extra |= {"thinking": {"type": "adaptive"}, "output_config": {"effort": effort}}
        if fallback:
            extra |= {"betas": [FALLBACK_BETA], "model_kwargs": {"fallbacks": "default"}}
        return ChatAnthropic(
            model=model_name,
            api_key=config.anthropic_key or SecretStr(""),
            timeout=config.model_timeout_s,
            max_tokens=GRADER_REPLY,
            **extra,
        )
    if provider == "ollama":
        # Reasoning off: a thinking model otherwise spends thousands of tokens before each call.
        return ChatOllama(
            model=model_name,
            temperature=0,
            num_ctx=LOCAL_CONTEXT,
            num_predict=LOCAL_REPLY,
            reasoning=False,
            format="json" if json_mode else None,
        )
    return model(config, spec)
