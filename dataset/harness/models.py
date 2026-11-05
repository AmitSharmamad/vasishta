"""The chat model for a spec: the server's own choice, except a local Ollama model gets a window
large enough for the instructions and the tools, which the server leaves at Ollama's default."""

from langchain_core.language_models import BaseChatModel
from langchain_ollama import ChatOllama

from vasishta.agent.providers.langchain.model import model
from vasishta.config import Config

#: Tokens of context a local model is given; the instructions and the tools alone are thousands.
LOCAL_CONTEXT = 16_384
#: The most a local model may write per reply: a call or an answer, never an essay.
LOCAL_REPLY = 1_024


def chat(config: Config, spec: str | None = None, *, json_mode: bool = False) -> BaseChatModel:
    """The model for a spec; json_mode, for the grader, makes a local model answer with one JSON object."""
    name = spec or config.model
    provider, _, model_name = name.partition(":")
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
