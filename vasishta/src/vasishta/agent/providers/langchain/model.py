"""The model: OpenRouter for every provider's models, Anthropic direct, or local Ollama."""

from langchain_anthropic import ChatAnthropic
from langchain_core.language_models import BaseChatModel
from langchain_ollama import ChatOllama
from langchain_openrouter import ChatOpenRouter
from pydantic import SecretStr

from vasishta.config import Config

#: The models a chat may run on, named `<provider>:<model>`; a turn names one or rides the default.
MODELS = (
    "openrouter:openai/gpt-6-luna",
    "openrouter:anthropic/claude-haiku-5.5",
    "openrouter:meta/muse-spark-1.3-contributor",
    "openrouter:deepseek/deepseek-v4.1-flash-1017",
    "openrouter:deepseek/deepseek-v4.1-flash-1214",
    "openrouter:recursive/flint-v1.0:free",
    "openrouter:inception/mercury-2.5",
    "ollama:lfm3:1.7b-mlx-bf16",
    "anthropic:claude-haiku-5-5",
    "anthropic:claude-sonnet-5-5",
    "anthropic:claude-opus-5-5",
    "anthropic:claude-fable-5-1",
)


def model(config: Config, spec: str | None = None) -> BaseChatModel:
    """The named model, or the deployment's default, waiting at most the config's seconds."""
    provider, _, name = (spec or config.model).partition(":")
    if provider == "ollama":
        # The resident Ollama daemon at $OLLAMA_HOST, localhost:11434 when unset; no key.
        return ChatOllama(model=name, temperature=0)
    if provider == "anthropic":
        # No temperature: these models refuse any sampling setting; max_tokens is the model's own.
        return ChatAnthropic(
            model=name,
            api_key=config.anthropic_key or SecretStr(""),
            timeout=config.model_timeout_s,
        )
    # The OpenRouter SDK counts the request timeout in milliseconds; the config says seconds.
    return ChatOpenRouter(
        model_name=name,
        api_key=config.model_key,
        temperature=0,
        request_timeout=config.model_timeout_s * 1000,
    )
