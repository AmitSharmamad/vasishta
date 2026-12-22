"""Local stand-ins for what lies outside: an embedder, the outcomes, and a host around them."""

import asyncio
import json
import time
from collections.abc import Awaitable, Callable, MutableMapping, Sequence
from contextlib import AbstractAsyncContextManager, nullcontext
from dataclasses import dataclass, field
from datetime import UTC
from uuid import UUID

import httpx
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI, WebSocket
from langchain_anthropic import ChatAnthropic
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage
from langchain_core.messages.tool import ToolCall
from langchain_core.outputs import ChatGeneration, ChatResult
from langchain_core.tools import StructuredTool
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.memory import InMemorySaver
from psycopg import AsyncConnection
from psycopg.rows import DictRow, dict_row
from psycopg_pool import AsyncConnectionPool
from pydantic import Field

from vasishta.agent.http.users import COOKIE
from vasishta.agent.providers.langchain.agent import Graph, Middleware, agent, prompt
from vasishta.agent.providers.langchain.tools import tools
from vasishta.agent.tools.signature import SIGNATURES
from vasishta.config import Config, load
from vasishta.host import Connections, Host
from vasishta.world.ingress.event import Event
from vasishta.world.security.encryption import Encryption

Scope = MutableMapping[str, object]
Receive = Callable[[], Awaitable[Scope]]
Send = Callable[[Scope], Awaitable[None]]
App = Callable[[Scope, Receive, Send], Awaitable[None]]

DIMENSIONS = 8
#: The two users every test's tables hold: the admin, whom an app in a test is signed in as
#: unless it says otherwise, and another, for what must stay apart.
USER = UUID(int=0)
OTHER = UUID(int=1)
ACCOUNT = {"username": "admin@example.test", "name": "user", "password": "a long enough password"}
OTHERS = {"username": "other@example.test", "name": "other", "password": "a long enough password"}


def login(account: dict[str, str]) -> dict[str, str]:
    """What an account signs in with: its username and its password, the name left off."""
    return {"username": account["username"], "password": account["password"]}


async def body_of(receive: Receive) -> bytes:
    body = b""
    while True:
        message = await receive()
        part = message.get("body", b"")
        assert isinstance(part, bytes)
        body += part
        if not message.get("more_body"):
            return body


async def reply(send: Send, status: int, content_type: bytes, payload: bytes) -> None:
    start = {"type": "http.response.start", "status": status}
    await send({**start, "headers": [(b"content-type", content_type)]})
    await send({"type": "http.response.body", "body": payload})


async def unheard(scope: Scope, receive: Receive, send: Send) -> None:
    """Whatever is asked, nothing answers."""
    del scope, receive, send
    message = "nothing answers"
    raise httpx.ConnectError(message)


def vector(text: str) -> list[float]:
    """Each character counts in one of the dimensions, so different texts lie apart."""
    counts = [0.0] * DIMENSIONS
    for char in text:
        counts[ord(char) % DIMENSIONS] += 1
    return counts


@dataclass
class Embedder:
    """Answers /v1/embeddings with one small vector per input, a count of its characters."""

    seen: list[list[str]] = field(default_factory=list)

    async def app(self, scope: Scope, receive: Receive, send: Send) -> None:
        assert scope["path"] == "/v1/embeddings"
        request = json.loads(await body_of(receive))
        texts = request["input"]
        self.seen.append(texts)
        rows = [{"embedding": vector(t)} for t in texts]
        await reply(send, 200, b"application/json", json.dumps({"data": rows}).encode())


@dataclass
class Release:
    """Answers any path with one file, as a vendor's release does, and embeds as the embedder."""

    data: bytes
    embedder: Embedder = field(default_factory=Embedder)

    async def app(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["path"] == "/v1/embeddings":
            await self.embedder.app(scope, receive, send)
            return
        await reply(send, 200, b"application/octet-stream", self.data)


@dataclass
class Outcomes:
    """What the host was asked to do for events: the code run, and what it printed."""

    runs: list[tuple[str, Event]] = field(default_factory=list)
    stdout: str = '{"done": true}'

    async def run(self, config: Config, code: str, event: Event) -> str:
        del config
        self.runs.append((code, event))
        return self.stdout


@dataclass
class Socket:
    """A page's side of a WebSocket: what it says waits in a queue, what it is told in another."""

    said: asyncio.Queue[Scope] = field(default_factory=asyncio.Queue)
    told: asyncio.Queue[Scope] = field(default_factory=asyncio.Queue)
    #: Whether the page has gone: what it is told then fails, as on a closed connection.
    gone: bool = False

    async def send(self, message: Scope) -> None:
        if self.gone:
            raise OSError
        await self.told.put(message)

    def opened(self) -> WebSocket:
        """The server's side, once the page has asked to connect."""
        self.said.put_nowait({"type": "websocket.connect"})
        return WebSocket({"type": "websocket"}, self.said.get, self.send)

    def say(self, **parts: object) -> None:
        self.said.put_nowait({"type": "websocket.receive", **parts})

    def leave(self) -> None:
        self.said.put_nowait({"type": "websocket.disconnect"})


@dataclass
class Transaction:
    """Every request of the app gets this one connection: the test's rolled-back transaction."""

    connection: AsyncConnection[DictRow]

    def connections(self) -> AbstractAsyncContextManager[AsyncConnection[DictRow]]:
        return nullcontext(self.connection)


def host_with(
    http: httpx.AsyncClient, encryption: Encryption, outcomes: Outcomes, **overrides: object
) -> Host:
    """A host around any client, with any of the config's fields overridden."""
    overrides.setdefault("handshake_wait_s", 0.0)  # no vendor pings back in a test's transaction
    overrides.setdefault("window", True)  # the tests see the window whatever the env file says
    overrides.setdefault("process", True)  # and the chat tools, the same
    overrides.setdefault("inject", True)  # and memories shown unasked, the same
    overrides.setdefault(
        "admin_username", ACCOUNT["username"]
    )  # the admin is the test's first user
    config = load().model_copy(update=overrides)
    return Host(
        config=config,
        pool=AsyncConnectionPool(
            config.dsn.get_secret_value(),
            open=False,
            connection_class=AsyncConnection[DictRow],
            kwargs={"row_factory": dict_row},
        ),
        http=http,
        encryption=encryption,
        run=outcomes.run,
        now=time.time,
        scheduler=AsyncIOScheduler(timezone=UTC),
    )


async def signed_in(app: FastAPI, account: dict[str, str] = ACCOUNT) -> httpx.AsyncClient:
    """A fresh client of the app signed in as the account, with the cookie the server set."""
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://agent") as signing:
        made = await signing.post("/login", json=login(account))
    held = {COOKIE: made.cookies[COOKIE]}
    return httpx.AsyncClient(transport=transport, base_url="http://agent", cookies=held)


def host_for(
    app: App, encryption: Encryption, outcomes: Outcomes | None = None, **overrides: object
) -> Host:
    """A host whose client reaches a local app in this process, with no socket."""
    client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app))
    return host_with(client, encryption, Outcomes() if outcomes is None else outcomes, **overrides)


class Scripted(BaseChatModel):
    """A model that answers from a script, one reply per call, and keeps what it was shown."""

    replies: list[AIMessage]
    seen: list[list[BaseMessage]] = Field(default_factory=list)

    def _generate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: object = None,
        **kwargs: object,
    ) -> ChatResult:
        del stop, run_manager, kwargs
        self.seen.append(list(messages))
        return ChatResult(generations=[ChatGeneration(message=self.replies.pop(0))])

    @property
    def _llm_type(self) -> str:
        return "scripted"

    def bind_tools(self, tools: object, **kwargs: object) -> "Scripted":
        del tools, kwargs
        return self


class Claude(ChatAnthropic):
    """A Claude that calls nobody: it answers "done" and keeps what it was shown."""

    seen: list[BaseMessage] = Field(default_factory=list)

    async def _agenerate(
        self, messages: list[BaseMessage], *rest: object, **named: object
    ) -> ChatResult:
        del rest, named
        self.seen.extend(messages)
        return ChatResult(generations=[ChatGeneration(message=AIMessage("done"))])


#: The world tools, whose calls say what they rest on; the kernel's and the window's do not.
CITING = {one.name for one in SIGNATURES if one.traits is not None}


def step(call_id: str, name: str, **arguments: object) -> AIMessage:
    """One model message making one call; a world call rests on nothing unless the test says."""
    if name in CITING:
        arguments = {"citations": [], **arguments}
    return AIMessage(content="", tool_calls=[ToolCall(id=call_id, name=name, args=arguments)])


def graph_over(
    host: Host,
    connections: Connections,
    model: BaseChatModel,
    kept: Sequence[Middleware],
    saver: BaseCheckpointSaver[str] | None = None,
) -> Graph:
    """The agent as the server builds it, over the test's host and connections.

    Saved in memory unless a saver is given.
    """
    saver = InMemorySaver() if saver is None else saver
    return agent(model, tools(host, connections, saver), kept, saver, prompt(window=True))


def bound_over(host: Host, connections: Connections) -> list[StructuredTool]:
    """The tools alone, over a saver nothing else sees."""
    return tools(host, connections, InMemorySaver())
