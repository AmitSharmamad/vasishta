"""The Terminal window's shell: `sh` in the sandbox on a terminal, its bytes over a WebSocket."""

import asyncio
import fcntl
import os
import pty
import signal
import struct
import termios
from asyncio.subprocess import DEVNULL, Process
from dataclasses import dataclass
from typing import Annotated, Self
from uuid import uuid4

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from vasishta.config import Config

#: The most a terminal keeps of what the shell printed, read at once: a full redraw in one frame.
READ_BYTES = 65_536
#: Seconds the docker client is given to hang up once its shell has gone, before it is killed.
GRACE_S = 5
#: Kill every process in the sandbox that carries the shell's mark: `docker exec` leaves them
#: running when its client hangs up, and what the shell started carries the mark too.
KILL = (
    'for p in /proc/[0-9]*; do tr "\\0" "\\n" < "$p/environ" 2>/dev/null'
    ' | grep -qx "TERMINAL=$1" && kill -9 "${p#/proc/}"; done; true'
)
#: Where the shell starts, and its home: the one folder of the sandbox it can write to.
WORK = "/work"
#: A terminal's rows and columns are kept in 16 bits.
MOST = 65_535


class Size(BaseModel):
    """The window's terminal in characters: on the address at the start, as text when it changes."""

    model_config = {"frozen": True, "extra": "forbid"}

    rows: int = Field(ge=1, le=MOST)
    cols: int = Field(ge=1, le=MOST)


def fit(fd: int, size: Size) -> None:
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", size.rows, size.cols, 0, 0))


@dataclass(frozen=True)
class Shell:
    """`docker exec -it` into the sandbox, its terminal's other side kept here."""

    process: Process
    fd: int
    sandbox: str
    #: Set as TERMINAL in the shell's environment, so its processes can be found to stop them.
    mark: str

    @classmethod
    async def start(cls, config: Config, size: Size) -> Self:
        fd, far = pty.openpty()
        fit(fd, size)
        mark = uuid4().hex
        process = await asyncio.create_subprocess_exec(
            "docker",
            "exec",
            "-it",
            "-e",
            f"TERMINAL={mark}",
            "-e",
            f"HOME={WORK}",
            "-w",
            WORK,
            config.sandbox.name,
            "/bin/sh",
            stdin=far,
            stdout=far,
            stderr=far,
        )
        os.close(far)
        return cls(process, fd, config.sandbox.name, mark)

    def resize(self, size: Size) -> None:
        """The terminal made the new size; the docker client is told, and tells the sandbox."""
        fit(self.fd, size)
        self.process.send_signal(signal.SIGWINCH)

    async def read(self) -> bytes:
        """What the shell printed since; empty once it has gone."""
        try:
            return await asyncio.to_thread(os.read, self.fd, READ_BYTES)
        except OSError:
            return b""

    async def write(self, keys: bytes) -> None:
        """The keys to the shell; dropped once it has gone, as the window is closing then."""
        try:
            await asyncio.to_thread(os.write, self.fd, keys)
        except OSError:
            return

    async def stop(self) -> None:
        """The shell's processes in the sandbox killed; the docker client ends with them."""
        killer = await asyncio.create_subprocess_exec(
            "docker",
            "exec",
            self.sandbox,
            "sh",
            "-c",
            KILL,
            "sh",
            self.mark,
            stdout=DEVNULL,
            stderr=DEVNULL,
        )
        await killer.wait()
        try:
            await asyncio.wait_for(self.process.wait(), GRACE_S)
        except TimeoutError:
            self.process.kill()
            await self.process.wait()


@dataclass(frozen=True)
class Terminal:
    config: Config

    def routes(self) -> APIRouter:
        """The Terminal window's shell, one line per route."""
        router = APIRouter()
        router.add_api_websocket_route("/terminal", self.connect)
        return router

    async def connect(self, websocket: WebSocket, size: Annotated[Size, Query()]) -> None:
        """WS /terminal?rows=&cols=: a shell for as long as the window keeps it open.

        In: keys as bytes, a new size as text. Out: what the shell prints, as bytes.
        """
        await websocket.accept()
        shell = await Shell.start(self.config, size)
        printed = asyncio.create_task(self.printed(websocket, shell))
        try:
            await self.typed(websocket, shell)
        finally:
            await shell.stop()
            await printed
            os.close(shell.fd)

    async def typed(self, websocket: WebSocket, shell: Shell) -> None:
        """Keys and sizes to the shell until the window goes."""
        while (message := await websocket.receive())["type"] != "websocket.disconnect":
            if message.get("bytes"):
                await shell.write(message["bytes"])
            if message.get("text"):
                shell.resize(Size.model_validate_json(message["text"]))

    async def printed(self, websocket: WebSocket, shell: Shell) -> None:
        """What the shell prints, to the window; the window is closed once the shell has gone."""
        try:
            while chunk := await shell.read():
                await websocket.send_bytes(chunk)
            await websocket.close()
        except WebSocketDisconnect:
            return
