"""The one FastAPI app: the user's routes, one file each, and the world's inbound at /webhooks/."""

import asyncio
import json
from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager
from functools import partial
from uuid import UUID

import uvicorn
from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse
from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AIMessage
from langgraph.types import StateSnapshot

from vasishta.agent.http.accounts import Users
from vasishta.agent.http.apps import Apps
from vasishta.agent.http.chat import Chats
from vasishta.agent.http.credentials import Credentials
from vasishta.agent.http.desktop import Desktops
from vasishta.agent.http.events import Error
from vasishta.agent.http.files import Files
from vasishta.agent.http.journey import Journey
from vasishta.agent.http.marketplace import Marketplace
from vasishta.agent.http.memories import Memories
from vasishta.agent.http.notifications import Notifications
from vasishta.agent.http.search import Documents
from vasishta.agent.http.services import Services
from vasishta.agent.http.settings import Shown
from vasishta.agent.http.terminal import Terminal
from vasishta.agent.http.timers import Timers
from vasishta.agent.http.tools import Tools
from vasishta.agent.http.turns import Turns
from vasishta.agent.http.webhooks import Webhooks
from vasishta.agent.providers.langchain.agent import Graph, graphs, saver
from vasishta.agent.providers.langchain.owner import config_for
from vasishta.agent.providers.langchain.pointers import heard, unstamped, words
from vasishta.config import Config, load
from vasishta.host import Connections, Host, build, close
from vasishta.pointers import short, shown
from vasishta.world.apps.registry import registered_at_boot
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.ingress.event import Event
from vasishta.world.ingress.notification import Notification
from vasishta.world.sandbox.run import PYTHON, run
from vasishta.world.timer.scheduler import armed

#: What each refusal answers over HTTP.
STATUS = {
    Refusal.UNKNOWN_SERVICE: 404,
    Refusal.MALFORMED_CALL: 422,
    Refusal.HOST_NOT_ALLOWED: 403,
    Refusal.AUTH_MISSING: 404,
    Refusal.CREDENTIAL_MISSING: 404,
    Refusal.SIGN_IN_REQUIRED: 401,
    Refusal.CREDENTIAL_EXPIRED: 401,
    Refusal.CREDENTIAL_REJECTED: 401,
    Refusal.PAYLOAD_INVALID: 422,
    Refusal.TOO_LARGE: 413,
    Refusal.NOT_LIVE: 409,
    Refusal.NOT_ALLOWED: 403,
    Refusal.UNREACHABLE: 502,
}


async def refused(request: Request, error: Exception) -> JSONResponse:
    """A refusal under any route: its name and message, with its status."""
    del request
    assert isinstance(error, Refused)
    body = {"refusal": error.refusal, "message": error.message}
    return JSONResponse(body, status_code=STATUS[error.refusal])


async def run_code(config: Config, code: str, event: Event) -> str:
    """An action outcome: the code run in the sandbox with the event as JSON in $EVENT."""
    bound = "EVENT=" + json.dumps(event.model_dump(mode="json"))
    return (await run(config, code, (bound, *PYTHON))).stdout


def answer(held: StateSnapshot) -> str:
    """What the agent said as its turn ended; nothing when the turn was stopped or failed."""
    messages = held.values.get("messages", [])
    last = messages[-1] if messages else None
    if not isinstance(last, AIMessage) or last.tool_calls:
        return ""
    return unstamped(words(last.content)).strip()


def failure(frames: list[str]) -> str:
    """Why a turn ended with no answer: the error its stream ends on, or that it was stopped."""
    head, _, data = (frames[-1] if frames else "").partition("\ndata: ")
    if head != "event: error":
        return "the chat ended with no answer"
    return Error.model_validate_json(data).message


async def start_chat(
    connections: Connections, chats: Chats, event: Event, user_id: UUID, context: str
) -> None:
    """An agent outcome: a chat under the event's own hash, and the user told how its turn ended.

    The event is only named in the first message: read as a result, it is never the user's word.
    """
    chat_id = short(event.id)
    first = heard(f"{context}\n\nWhat arrived is {shown('event', event.id)}: read it first.")
    again = partial(chats.events, chat_id, graph=chats.graph, user_id=user_id)
    turn = chats.turns.begin(chat_id, again, InputAgentState(messages=[first]), 0)
    await asyncio.wait([turn.task])
    held = await chats.graph.aget_state(config_for(chat_id, user_id))
    waits = any(task.interrupts for task in held.tasks)
    message = f"Waiting for you: {context}" if waits else answer(held)
    async with connections() as connection:
        if message:
            await Notification.write(connection, event.id, message)
            await event.done(connection)
        else:
            await event.failed(connection, failure(turn.frames))


def fitted(
    built: FastAPI,
    host: Host,
    connections: Connections,
    graph: Graph,
    named: Mapping[str, Graph] | None = None,
) -> None:
    """Each concern's routes included on the app behind sign-in, the world's inbound mounted.

    Open: sign-in itself, the OAuth landing, and the vendors' inbound; nothing else.
    """
    users = Users(host, connections)
    credentials = Credentials(host, connections)
    webhooks = Webhooks(host, connections)
    apps = Apps(host, connections)
    guard = [Depends(users.signed_in)]
    built.include_router(users.routes())
    built.include_router(credentials.landed())
    built.include_router(users.guarded(), dependencies=guard)
    built.include_router(apps.files(), dependencies=guard)
    built.include_router(Services(host, connections).routes(), dependencies=guard)
    built.include_router(credentials.routes(), dependencies=guard)
    built.include_router(Files(host.config).routes(), dependencies=guard)
    built.include_router(Marketplace(host, connections).routes(), dependencies=guard)
    built.include_router(apps.routes(), dependencies=guard)
    built.include_router(webhooks.routes(), dependencies=guard)
    built.include_router(Timers(host, connections).routes(), dependencies=guard)
    built.include_router(Notifications(connections).routes(), dependencies=guard)
    built.include_router(Shown(host.config).routes(), dependencies=guard)
    built.include_router(Documents(host, connections).routes(), dependencies=guard)
    built.include_router(Memories(connections).routes(), dependencies=guard)
    chats = Chats(connections, graph, Turns(graph), named or {})
    host.starter.start = partial(start_chat, connections, chats)
    built.include_router(chats.routes(), dependencies=guard)
    built.include_router(chats.turns.routes(), dependencies=guard)
    built.include_router(Journey(connections, graph).routes(), dependencies=guard)
    built.include_router(Tools(host, connections).routes(), dependencies=guard)
    built.include_router(Terminal(host.config).routes(), dependencies=guard)
    built.include_router(Desktops(host).routes(), dependencies=guard)
    built.mount("/webhooks", webhooks.inbound)


def application(
    host: Host,
    connections: Connections,
    graph: Graph,
    named: Mapping[str, Graph] | None = None,
) -> FastAPI:
    """The app on a host already built, as a test makes it."""
    built = FastAPI(
        title="vasishta", docs_url=None, redoc_url=None, exception_handlers={Refused: refused}
    )
    fitted(built, host, connections, graph, named)
    return built


@asynccontextmanager
async def served(built: FastAPI) -> AsyncIterator[None]:
    """While served: the host built from the environment, the graphs bound, the routes fitted."""
    config = load()
    host = await build(config, run_code)
    try:
        async with saver(config) as checkpointer:
            graph, named = graphs(host, checkpointer)
            fitted(built, host, host.pool.connection, graph, named)
            await armed(host, host.pool.connection)
            await registered_at_boot(host, host.pool.connection)
            host.scheduler.start()
            yield
    finally:
        await close(host)


def app() -> FastAPI:
    """What uvicorn imports, and imports again on every change: the app, filled as it starts."""
    # The refusal handler is given here: the lifespan runs on the app's first call, after the
    # error middleware is built, so a handler added there never takes effect.
    return FastAPI(
        title="vasishta",
        docs_url=None,
        redoc_url=None,
        lifespan=served,
        exception_handlers={Refused: refused},
    )


def main() -> None:
    config = load()
    uvicorn.run(
        "vasishta.agent.http.server:app",
        factory=True,
        host=config.address,
        port=config.port,
        reload=True,
    )
