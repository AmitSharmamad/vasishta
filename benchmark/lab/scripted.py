"""A model that plays a fixed script of calls: what proves the agent with no model paid for."""

import json

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage, ToolMessage
from langchain_core.messages.tool import ToolCall
from langchain_core.outputs import ChatGeneration, ChatResult
from pydantic import JsonValue

#: Where a step names the file the last run of code left.
FILE = "{file}"


def written(messages: list[BaseMessage]) -> str:
    """The path of the file the last run of code left; empty when no run left one."""
    runs = [one for one in messages if isinstance(one, ToolMessage) and one.name == "python"]
    files = json.loads(str(runs[-1].content))["files"] if runs else []
    return str(files[0]["path"]) if files else ""


def filled(value: JsonValue, path: str) -> JsonValue:
    """A step's fields with the file's place taken by its path."""
    if isinstance(value, list):
        return [filled(one, path) for one in value]
    if isinstance(value, dict):
        return {key: filled(one, path) for key, one in value.items()}
    return value.replace(FILE, path) if isinstance(value, str) else value


class Scripted(BaseChatModel):
    """One step per model call, in order, then a last word."""

    #: Each step names one tool and gives its fields.
    steps: list[dict[str, JsonValue]]

    def _generate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: object = None,
        **kwargs: object,
    ) -> ChatResult:
        del stop, run_manager, kwargs
        done = sum(1 for one in messages if isinstance(one, AIMessage))
        reply = AIMessage(content="Done.")
        if done < len(self.steps):
            name, fields = next(iter(self.steps[done].items()))
            args = filled(fields, written(messages))
            assert isinstance(args, dict)
            reply = AIMessage(
                content="", tool_calls=[ToolCall(id=f"s{done}", name=name, args=args)]
            )
        return ChatResult(generations=[ChatGeneration(message=reply)])

    @property
    def _llm_type(self) -> str:
        return "scripted"

    def bind_tools(self, tools: object, **kwargs: object) -> "Scripted":
        del tools, kwargs
        return self
