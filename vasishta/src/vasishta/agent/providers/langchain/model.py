"""The model: OpenRouter for every provider, Anthropic, OpenAI or Gemini direct, or local Ollama."""

from langchain.chat_models import init_chat_model
from langchain_core.language_models import BaseChatModel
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
    "anthropic:claude-sonnet-5-6",
    "anthropic:claude-opus-5-6",
    "anthropic:claude-fable-5-1",
)

#: The Claude models that are sent THINKING.
CLAUDE_5_6 = ("claude-sonnet-5-6", "claude-opus-5-6")

#: Medium effort. The window's fill line and a fold change what the model saw before it thought, and
#: these models refuse such a chat unless told to drop that thinking; the beta allows the setting.
THINKING: dict[str, object] = {
    "effort": "medium",
    "thinking": {
        "type": "adaptive",
        "block_binding": {"prefix_mismatch_behavior": "drop_block"},
    },
    "betas": ["thinking-binding-controls-2026-08-01"],
}

#: Sent where a key is not set: a client refuses to be built on an empty one, and the server must
#: start without it. The provider refuses the turn.
ABSENT = SecretStr("not-set")

#: The provider a model's name begins with, and LangChain's name for it.
PROVIDERS = {
    "openrouter": "openrouter",
    "anthropic": "anthropic",
    "openai": "openai",
    "gemini": "google_genai",
    "ollama": "ollama",
}


def model(config: Config, spec: str | None = None) -> BaseChatModel:
    """The named model, or the deployment's default, waiting at most the config's seconds."""
    provider, _, name = (spec or config.model).partition(":")
    seconds = config.model_timeout_s
    given: dict[str, dict[str, object]] = {
        # The OpenRouter SDK counts the request timeout in milliseconds; the config says seconds.
        "openrouter": {
            "api_key": config.model_key or ABSENT,
            "temperature": 0,
            "timeout": seconds * 1000,
        },
        # No temperature: these models refuse any sampling setting; max_tokens is the model's own.
        "anthropic": {"api_key": config.anthropic_key or ABSENT, "timeout": seconds},
        "openai": {"api_key": config.openai_key or ABSENT, "temperature": 0, "timeout": seconds},
        "gemini": {"api_key": config.gemini_key or ABSENT, "temperature": 0, "timeout": seconds},
        # The resident Ollama daemon at $OLLAMA_HOST, localhost:11434 when unset; no key.
        "ollama": {"temperature": 0},
    }
    if name in CLAUDE_5_6:
        given["anthropic"].update(THINKING)
    # The two settings named as None tell the type checker that a plain model comes back.
    return init_chat_model(
        name,
        model_provider=PROVIDERS[provider],
        configurable_fields=None,
        config_prefix=None,
        **given[provider],
    )
