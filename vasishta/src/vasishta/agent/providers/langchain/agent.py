"""The graph: LangChain's agent over the model, the tools, the instructions and a checkpointer."""

from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from pathlib import Path

from langchain.agents import create_agent
from langchain.agents.middleware import AgentMiddleware
from langchain.agents.middleware.types import AgentState, InputAgentState, OutputAgentState
from langchain_anthropic import ChatAnthropic
from langchain_anthropic.middleware import AnthropicPromptCachingMiddleware
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import SystemMessage
from langchain_core.tools import StructuredTool
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.graph.state import CompiledStateGraph
from psycopg import AsyncConnection
from psycopg.rows import DictRow, dict_row
from psycopg_pool import AsyncConnectionPool

from vasishta.agent.providers.langchain.cached import MARK, Cached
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
    pool = AsyncConnectionPool(
        config.dsn.get_secret_value() + SCHEMA,
        open=False,
        connection_class=AsyncConnection[DictRow],
        kwargs={"autocommit": True, "prepare_threshold": 0, "row_factory": dict_row},
    )
    # A pool, since a read cut off by a closed page can break its connection: a pool replaces it.
    async with pool:
        kept = AsyncPostgresSaver(pool)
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
        system_prompt=cached(instructions) if isinstance(model, ChatAnthropic) else instructions,
        middleware=middleware,
        checkpointer=checkpointer,
    )


def cached(instructions: str) -> SystemMessage:
    """The instructions with Claude's cache mark at their end; it covers the tools before them."""
    return SystemMessage([{"type": "text", "text": instructions, "cache_control": MARK}])


def graphs(host: Host, checkpointer: BaseCheckpointSaver[str]) -> tuple[Graph, dict[str, Graph]]:
    """The agent on the configured model, and the same agent on each model a turn may name."""
    config = host.config
    bound = tools(host, host.pool.connection, checkpointer)
    connections = host.pool.connection
    kept: list[Middleware] = [
        Lookup(host, connections),
        SignIn(),
        Citations(host, connections, checkpointer),
        Interrupts(),
        Load(),
        Pictures(config),
    ]
    if config.window:
        kept.insert(1, Pointers(config.window_tokens))
        kept.append(Cached())
    else:
        kept.append(AnthropicPromptCachingMiddleware(unsupported_model_behavior="ignore"))
    if config.hitl:
        kept.insert(0, pauses())
    told = prompt(
        window=config.window, process=config.process, inject=config.inject, memory=config.memory
    )
    graph = agent(model(config), bound, kept, checkpointer, told)
    named = {name: agent(model(config, name), bound, kept, checkpointer, told) for name in MODELS}
    return graph, named
