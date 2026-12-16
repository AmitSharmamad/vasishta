"""The Terminal window's shell in the real sandbox: keys in, print out, nothing left after it."""

import asyncio
import os

import httpx
import pytest

from tests.world.fakes import Outcomes, Socket, host_with
from vasishta.agent.http.terminal import Shell, Size, Terminal
from vasishta.config import Config
from vasishta.world.sandbox.run import SHELL, run
from vasishta.world.security.encryption import Encryption

SIZE = Size(rows=24, cols=80)
#: Seconds the docker client is given to begin listening for a new size: one sent sooner is lost.
SETTLE = 1


@pytest.fixture
def config(encryption: Encryption) -> Config:
    return host_with(httpx.AsyncClient(), encryption, Outcomes()).config


async def running(config: Config, shell: Shell) -> int:
    """How many processes in the sandbox carry the shell's mark."""
    count = f"grep -lz TERMINAL={shell.mark} /proc/[0-9]*/environ 2>/dev/null | wc -l"
    return int((await run(config, count, SHELL)).stdout)


async def printed(page: Socket, wanted: bytes) -> None:
    """Back once the page was told the words."""
    seen = b""
    while wanted not in seen:
        told = await page.told.get()
        assert told["type"] == "websocket.send"
        data = told["bytes"]
        assert isinstance(data, bytes)
        seen += data


async def closed(page: Socket) -> None:
    while (await page.told.get())["type"] != "websocket.close":
        pass


async def test_keys_go_in_and_what_the_shell_prints_comes_out(config: Config) -> None:
    page = Socket()
    terminal = Terminal(config)
    shell = asyncio.create_task(terminal.connect(page.opened(), SIZE))
    assert (await page.told.get())["type"] == "websocket.accept"
    page.say(bytes=b"echo $((40 + 2)); pwd\n")
    await printed(page, b"42\r\n/work\r\n")
    await asyncio.sleep(SETTLE)
    page.say(text=Size(rows=30, cols=100).model_dump_json())
    page.say(bytes=b"until stty size | grep '30 100'; do sleep 0.1; done\n")
    await printed(page, b"\r\n30 100\r\n")
    page.leave()
    await shell


async def test_a_shell_that_exits_closes_its_window(config: Config) -> None:
    page = Socket()
    shell = asyncio.create_task(Terminal(config).connect(page.opened(), SIZE))
    assert (await page.told.get())["type"] == "websocket.accept"
    page.say(bytes=b"echo $((40 + 2)); exit\n")
    await printed(page, b"42\r\n")
    await closed(page)
    page.leave()
    await shell


async def test_a_window_that_goes_leaves_nothing_running(config: Config) -> None:
    page = Socket()
    shell = await Shell.start(config, SIZE)
    await shell.write(b"sleep 600 &\n")
    while await running(config, shell) < len(("sh", "sleep")):
        pass
    websocket = page.opened()
    await websocket.accept()
    page.gone = True
    await Terminal(config).printed(websocket, shell)
    await shell.stop()
    assert shell.process.returncode is not None
    assert await running(config, shell) == 0
    await shell.write(b"late\n")
    assert await shell.read() == b""
    os.close(shell.fd)
