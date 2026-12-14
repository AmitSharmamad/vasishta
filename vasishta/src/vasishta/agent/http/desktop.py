"""The user's open desktop: one socket for the agent's acts out and the page's screens back."""

import asyncio
import base64
from dataclasses import dataclass
from typing import Annotated

from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect
from pydantic import TypeAdapter
from starlette.websockets import WebSocketState

from vasishta.agent.http.users import Me, who
from vasishta.computer_use.call import Answer, Report
from vasishta.computer_use.desktop import Sent
from vasishta.computer_use.window import Window
from vasishta.host import Connections, Host
from vasishta.world.core.refusals import Refused
from vasishta.world.sandbox.files import stage

#: What the page sends: its list of windows, or the screen after an act.
HEARD: TypeAdapter[Answer | Report] = TypeAdapter(Answer | Report)
#: The close code a page is let go with when another page of the user connects.
ELSEWHERE = 4009


@dataclass(frozen=True)
class Desktops:
    host: Host
    connections: Connections

    def routes(self) -> APIRouter:
        """The user's desktop, one line per route."""
        router = APIRouter()
        router.add_api_websocket_route("/desktop", self.connect)
        return router

    async def connect(self, websocket: WebSocket, me: Annotated[Me, Depends(who)]) -> None:
        """WS /desktop: the page's socket for as long as the desktop is open.

        Out: each act as JSON. In: the page's windows, and the screen after each act.
        """
        await websocket.accept()
        sent = self.host.desktop.connect(me.id)
        sending = asyncio.create_task(self.sending(websocket, sent))
        try:
            while (message := await websocket.receive())["type"] != "websocket.disconnect":
                await self.heard(me, HEARD.validate_json(message["text"]))
        finally:
            sent.put_nowait(None)
            await sending
            if self.host.desktop.gone(me.id, sent):
                async with self.connections() as connection:
                    await Window.kept(connection, me.id, [])

    async def sending(self, websocket: WebSocket, sent: Sent) -> None:
        """Each act to the page; a page still open when another connects is let go."""
        try:
            while (act := await sent.get()) is not None:
                await websocket.send_text(act.model_dump_json())
            if websocket.client_state == WebSocketState.CONNECTED:
                await websocket.close(code=ELSEWHERE)
        except WebSocketDisconnect:
            return

    async def heard(self, me: Me, page: Answer | Report) -> None:
        """The page's windows kept as rows; a screen handed to the call that waits for it."""
        if isinstance(page, Report):
            async with self.connections() as connection:
                await Window.kept(connection, me.id, page.windows)
            return
        screen = page.screen
        if page.picture is not None:
            kept = stage(
                self.host.config, base64.b64decode(page.picture), "image/png", "window.png"
            )
            screen = screen.model_copy(update={"picture": kept.path})
        try:
            self.host.desktop.answer(me.id, page.act, screen)
        except Refused:
            return  # a screen that came after its call gave up waiting is dropped
