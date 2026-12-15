"""Open in LangChain's loop: what a pointer names found for this user, then shown on the desktop."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from functools import partial
from uuid import UUID

from langchain.agents.middleware.types import ToolCallRequest
from langchain_core.messages import AnyMessage
from langchain_core.tools import StructuredTool
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.types import Command
from pydantic import ValidationError, create_model

from vasishta.agent.providers.langchain.owner import chat_of, user_of
from vasishta.agent.providers.langchain.pointers import results
from vasishta.agent.providers.langchain.window import (
    Injected,
    answer,
    own,
    parent,
    refused,
    saved,
)
from vasishta.agent.tools.computer_use import opens
from vasishta.agent.tools.signature import Reason, malformed
from vasishta.computer_use.call import Opening
from vasishta.computer_use.window import Window
from vasishta.host import Connections, Host
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import named, parts, shown
from vasishta.world.apps.registry import address, listed
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.sandbox.files import located
from vasishta.world.services.document import Document
from vasishta.world.timer.timer import Timer

#: The kinds stamped on a chat's messages: each opens the chat that holds it.
STAMPED = ("user", "answer", "result", "fold")


@dataclass(frozen=True)
class Asked:
    """One open as it is found: the pointer's name, whose it is, and the chat it was asked in."""

    name: str
    user_id: UUID
    messages: list[AnyMessage]


@dataclass(frozen=True)
class Found:
    """Each kind found its own way, the rows through their tables, the messages through chats."""

    host: Host
    connections: Connections
    saver: BaseCheckpointSaver[str]

    async def file(self, asked: Asked) -> Opening:
        if not located(self.host.config, asked.name).is_file():
            message = f"no file {asked.name}: give the path a run made"
            raise Refused(Refusal.MALFORMED_CALL, message)
        return Opening(kind="file", id=asked.name)

    async def chat(self, asked: Asked) -> Opening:
        if not await saved(self.saver, asked.name, asked.user_id):
            message = f"no chat {shown('chat', asked.name)} of yours"
            raise Refused(Refusal.MALFORMED_CALL, message)
        return Opening(kind="chat", id=asked.name)

    async def stamped(self, asked: Asked, kind: str) -> Opening:
        """The chat that holds the message: this one, or one it continued from."""
        chat, messages = chat_of(), asked.messages
        while asked.name not in dict(results(messages)):
            above = parent(messages)
            if above is None:
                message = f"no {named(kind, asked.name)} in this chat or the ones it continued from"
                raise Refused(Refusal.MALFORMED_CALL, message)
            chat, messages = above, await saved(self.saver, above, asked.user_id)
        return Opening(kind=kind, id=asked.name, chat=chat)

    async def memory(self, asked: Asked) -> Opening:
        async with self.connections() as connection:
            row = await Memory.get(connection, asked.name, asked.user_id)
        return Opening(kind="memory", id=str(row.id))

    async def document(self, asked: Asked) -> Opening:
        async with self.connections() as connection:
            await Document.get(connection, asked.name)
        return Opening(kind="document", id=asked.name)

    async def timer(self, asked: Asked) -> Opening:
        async with self.connections() as connection:
            row = await Timer.get(connection, asked.user_id, asked.name)
        return Opening(kind="timer", id=str(row.id))

    async def app(self, asked: Asked) -> Opening:
        """An installed app opened in its own window: a default's desktop address, else its name."""
        async with self.connections() as connection:
            apps = {one.name: one for one in await listed(connection)}
        app = apps.get(asked.name)
        if app is None:
            message = f"no app {named('app', asked.name)} is installed; search with kind app"
            raise Refused(Refusal.MALFORMED_CALL, message)
        return Opening(kind="app", id=address(app.entry) or asked.name)

    async def window(self, asked: Asked) -> Opening:
        async with self.connections() as connection:
            await Window.get(connection, asked.user_id, asked.name)
        return Opening(kind="window", id=asked.name)

    async def opened(self, user_id: UUID, opening: Opening) -> Window:
        """The window the desktop opened it in; a desktop that opened none refuses."""
        screen = await self.host.desktop.send(user_id, opens.NAME, opening)
        if screen.id is None:
            message = f"no app on the desktop opens this {opening.kind}"
            raise Refused(Refusal.NOT_ALLOWED, message)
        async with self.connections() as connection:
            return await Window.get(connection, user_id, screen.id)

    def of(self, kind: str) -> Callable[[Asked], Awaitable[Opening]]:
        """The way a kind is found; a message's kind, through the chats."""
        ways: dict[str, Callable[[Asked], Awaitable[Opening]]] = {
            "file": self.file,
            "chat": self.chat,
            "memory": self.memory,
            "document": self.document,
            "timer": self.timer,
            "window": self.window,
            "app": self.app,
        }
        return ways.get(kind) or partial(self.stamped, kind=kind)


@dataclass(frozen=True)
class OpenTool:
    found: Found

    async def invoke(self, **fields: object) -> Command[object]:
        given = Injected.model_validate(fields)
        call = opens.OpenCall.model_validate(own(fields))
        kind, name = parts(call.pointer)
        user = user_of()
        try:
            opening = await self.found.of(kind)(Asked(name, user, given.messages))
            window = await self.found.opened(user, opening.model_copy(update={"by": chat_of()}))
        except Refused as error:
            return refused(given.tool_call_id, opens.NAME, error)
        return answer(given.tool_call_id, opens.NAME, window.model_dump_json())


def asks(request: ToolCallRequest) -> bool:
    """Whether an open asks the user first, by open's traits; one that does not fit is refused."""
    try:
        call = opens.OpenCall.model_validate(own(request.tool_call["args"]))
    except ValidationError:
        return False
    return opens.apps(call)


def tools(
    host: Host, connections: Connections, saver: BaseCheckpointSaver[str]
) -> list[StructuredTool]:
    """Open, its schema the call with reason first and the state injected."""
    shape = create_model(opens.OpenCall.__name__, __base__=(opens.OpenCall, Reason, Injected))
    invoke = OpenTool(Found(host, connections, saver)).invoke
    return [
        StructuredTool.from_function(
            coroutine=invoke,
            name=opens.NAME,
            description=opens.DESCRIPTION,
            args_schema=shape,
            handle_validation_error=malformed,
        )
    ]
