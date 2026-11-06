"""Two models the harness puts in the agent's place: one that records what a real model was
handed, and the reference agent that knows which memory a task needs.

The recorder changes nothing the model sees or says. It keeps each call's messages and reply so
the removal test can hand the same step back with one cited thing taken out.
"""

import json
from pathlib import Path
from typing import Any

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage, messages_from_dict, messages_to_dict
from langchain_core.outputs import ChatGeneration, ChatResult

from harness.oracle import Oracle, body_of, stamped_users
from vasishta.agent.providers.langchain.pointers import words
from vasishta.kernel.memory.log import HEADER

Json = Any
GOLD = "memory:gold"


class Seen:
    """What one run's model was handed, call by call, and how its tools were bound."""

    def __init__(self) -> None:
        self.calls: list[tuple[list[BaseMessage], BaseMessage]] = []
        self.bound: dict[str, Json] = {}

    def saved(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        rows = [
            {"messages": messages_to_dict(messages), "reply": messages_to_dict([reply])[0]}
            for messages, reply in self.calls
        ]
        path.write_text(json.dumps({"bound": self.bound, "calls": rows}, default=str))


def loaded(path: Path) -> tuple[dict[str, Json], list[tuple[list[BaseMessage], BaseMessage]]]:
    """A run's record read back: how the tools were bound, and each call's messages and reply."""
    kept = json.loads(path.read_text())
    calls = [
        (messages_from_dict(row["messages"]), messages_from_dict([row["reply"]])[0])
        for row in kept["calls"]
    ]
    return kept["bound"], calls


class Recorder(BaseChatModel):
    """A chat model that hands every call to the real one and keeps what went in and came out."""

    inner: Any
    log: Any

    def bind_tools(self, tools: Any, **kwargs: Any) -> "Recorder":
        self.log.bound = {k: v for k, v in kwargs.items() if isinstance(v, (str, int, float, bool, type(None)))}
        return Recorder(inner=self.inner.bind_tools(tools, **kwargs), log=self.log)

    def _generate(self, messages: list[BaseMessage], stop: Any = None, run_manager: Any = None, **kwargs: Any) -> ChatResult:
        del run_manager
        reply = self.inner.invoke(messages, stop=stop, **kwargs)
        self.log.calls.append((list(messages), reply))
        return ChatResult(generations=[ChatGeneration(message=reply)])

    async def _agenerate(self, messages: list[BaseMessage], stop: Any = None, run_manager: Any = None, **kwargs: Any) -> ChatResult:
        del run_manager
        reply = await self.inner.ainvoke(messages, stop=stop, **kwargs)
        self.log.calls.append((list(messages), reply))
        return ChatResult(generations=[ChatGeneration(message=reply)])

    @property
    def _llm_type(self) -> str:
        return "recorder"


def shown_memories(messages: list[BaseMessage]) -> dict[str, str]:
    """Every memory the model can read, by its body: in a block the gate placed, or a recall's answer."""
    found: dict[str, str] = {}
    for message in messages:
        text = words(message.content)
        if isinstance(message, HumanMessage) and text.startswith(HEADER):
            for line in text.splitlines()[1:]:
                head, _, body = line.removeprefix("- ").partition("): ")
                pointer = head.partition(" (")[0]
                if pointer.startswith("memory#") and body:
                    found[body] = pointer
        elif isinstance(message, ToolMessage) and message.name == "recall":
            rows = body_of(message)
            for row in rows if isinstance(rows, list) else []:
                if isinstance(row, dict) and "id" in row and "body" in row:
                    found[str(row["body"])] = str(row["id"])
    return found


class Scripted(Oracle):
    """The dataset's reference agent, which also cites the memory a task was written around.

    `memory:gold` in a step's cites is that memory, found by its body among what the model was
    shown; a step with no such word is played exactly as the dataset's oracle plays it.
    """

    gold_body: str | None = None

    def _generate(self, messages: list[BaseMessage], stop: Any = None, run_manager: Any = None, **kwargs: Any) -> ChatResult:
        result = super()._generate(messages, stop=stop, run_manager=run_manager, **kwargs)
        reply = result.generations[0].message
        if not isinstance(reply, AIMessage) or not reply.tool_calls or self.gold_body is None:
            return result
        users = stamped_users(messages)
        last = messages.index(users[-1][1]) if users else -1
        done = sum(1 for m in messages[last + 1 :] if isinstance(m, AIMessage))
        steps = self.steps(messages)
        step = steps[done] if done < len(steps) else {}
        pointer = shown_memories(list(messages)).get(self.gold_body)
        if GOLD in step.get("cites", []) and pointer is not None:
            reply.tool_calls[0]["args"]["citations"].append(pointer)
        return result
