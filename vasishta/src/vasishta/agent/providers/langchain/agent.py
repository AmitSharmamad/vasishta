"""The graph: LangChain's agent over the model, the tools, the instructions and a checkpointer."""

from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from pathlib import Path

from langchain.agents import create_agent
from langchain.agents.middleware import AgentMiddleware
from langchain.agents.middleware.types import AgentState, InputAgentState, OutputAgentState
from langchain_anthropic.middleware import AnthropicPromptCachingMiddleware
from langchain_core.language_models import BaseChatModel
from langchain_core.tools import StructuredTool
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.graph.state import CompiledStateGraph

from vasishta.agent.providers.langchain.citations import Citations
from vasishta.agent.providers.langchain.interrupts import Interrupts
from vasishta.agent.providers.langchain.load import Load
from vasishta.agent.providers.langchain.lookup import Lookup
from vasishta.agent.providers.langchain.model import MODELS, model
from vasishta.agent.providers.langchain.pictures import Pictures
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.signin import SignIn
from vasishta.agent.providers.langchain.tools import pauses, tools
from vasishta.config import Config
from vasishta.host import Host

INSTRUCTIONS = Path(__file__).parents[2] / "instructions.md"
#: What a chat runs a turn on, and what stands between its model and its tools.
Graph = CompiledStateGraph[AgentState[None], None, InputAgentState, OutputAgentState[None]]
Middleware = AgentMiddleware[AgentState[None], None, None]
#: The checkpointer's tables land in the agent's schema, never the world's.
SCHEMA = "?options=-c%20search_path%3Dagent"


@asynccontextmanager
async def saver(config: Config) -> AsyncIterator[AsyncPostgresSaver]:
    """The Postgres checkpointer on our database, its tables made once, open while served."""
    async with AsyncPostgresSaver.from_conn_string(config.dsn.get_secret_value() + SCHEMA) as kept:
        await kept.setup()
        yield kept


def prompt(*, window: bool, process: bool = True, inject: bool = True, memory: bool = True) -> str:
    """What the model is told; a headed part (window, process, injected) only if its switch is on.

    A tool part's file goes under its heading; a part runs to the next heading as high as its own.
    """
    text = INSTRUCTIONS.read_text()
    for part in INSTRUCTIONS.parent.glob("tools/*/*.md"):
        heading = f"# {part.stem}\n"
        text = text.replace(heading, heading + part.read_text())
    for heading, told in (
        ("# window", window),
        ("# process", window and process),
        ("## injected", inject),
        ("# memory", memory),
    ):
        if told:
            continue
        lines = text.split("\n")
        start = lines.index(heading)
        level = len(heading) - len(heading.lstrip("#"))
        end = start + 1
        while end < len(lines) and not 0 < len(lines[end]) - len(lines[end].lstrip("#")) <= level:
            end += 1
        text = "\n".join(lines[:start] + lines[end:])
    return text


def agent(
    model: BaseChatModel,
    tools: list[StructuredTool],
    middleware: Sequence[Middleware],
    checkpointer: BaseCheckpointSaver[str],
    instructions: str,
) -> Graph:
    """What the chat runs a turn on; the model and the checkpointer are the caller's."""
    return create_agent(
        model,
        tools,
        system_prompt=instructions,
        middleware=middleware,
        checkpointer=checkpointer,
    )


def graphs(host: Host, checkpointer: BaseCheckpointSaver[str]) -> tuple[Graph, dict[str, Graph]]:
    """The agent on the configured model, and the same agent on each model a turn may name."""
    config = host.config
    bound = tools(host, host.pool.connection, checkpointer)
    connections = host.pool.connection
    kept: list[Middleware] = [
        pauses(),
        Lookup(host, connections),
        SignIn(),
        Citations(host, connections),
        Interrupts(),
        Load(),
        Pictures(config),
    ]
    if config.window:
        kept.insert(2, Pointers(config.window_tokens))
    else:
        # With the window on, its fill line changes every request, so the cache is never read.
        kept.append(AnthropicPromptCachingMiddleware(unsupported_model_behavior="ignore"))
    told = prompt(
        window=config.window, process=config.process, inject=config.inject, memory=config.memory
    )
    graph = agent(model(config), bound, kept, checkpointer, told)
    named = {name: agent(model(config, name), bound, kept, checkpointer, told) for name in MODELS}
    return graph, named
