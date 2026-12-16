# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""The server's own app on the benchmark's settings: its own database, sandbox and folders.

    uv run --project vasishta python benchmark/serve.py [--no-window]

The judge and memory are off: the agent is given no memory tool, is told nothing of memory and
is shown none. The window is on, so every result carries its id. With
`--no-window` it is off too, for a task that grades no link: results then carry no id. The
agent, its tools and its steps are the server's, built by the server's own functions; none of it
is written again here.
"""

import asyncio
import sys
from pathlib import Path
from urllib.parse import urlsplit

import uvicorn
from fastapi import FastAPI
from pydantic import HttpUrl, SecretStr
from vasishta.agent.http.server import fitted, refused, run_code
from vasishta.agent.providers.langchain.agent import graphs, saver
from vasishta.config import Config, load
from vasishta.host import build, close
from vasishta.world.apps.registry import registered_at_boot
from vasishta.world.core.refusals import Refused
from vasishta.world.timer.scheduler import armed

HERE = Path(__file__).parent
DATABASE = "vasishta_bench"
SANDBOX = "vasishta-bench-sandbox"
#: The live server listens on 8000.
PORT = 8010
#: This server as a test app's container reaches it, to bring a webhook's event.
PUBLIC = HttpUrl(f"http://host.docker.internal:{PORT}")
#: The one sign-up this server takes: the benchmark's own user.
ADMIN = "admin@benchmark.example"
#: What the server keeps on disk, each in this folder: the files the sandbox reads, what a run of
#: code leaves, and the apps of installed packages.
FOLDERS = ("files", "out", "apps")
#: The argument that switches the window off. A Claude run that folds stops with the window on:
#: a fold changes an earlier turn's thinking, which Anthropic refuses.
BARE = "--no-window"


def settings() -> Config:
    """The server's settings as its environment gives them, moved onto the benchmark's own place."""
    base = load()
    dsn = urlsplit(base.dsn.get_secret_value())._replace(path=f"/{DATABASE}").geturl()
    kept = {name: HERE / name for name in FOLDERS}
    moved = {
        "dsn": SecretStr(dsn),
        "sandbox": base.sandbox.model_copy(update={"name": SANDBOX}),
        "port": PORT,
        "public_url": PUBLIC,
        "admin_username": ADMIN,
        "judge": None,
        "window": BARE not in sys.argv[1:],
        "inject": False,
        "memory": False,
    }
    return base.model_copy(update={**kept, **moved})


async def serve() -> None:
    """The server's start sequence on these settings, until it is stopped."""
    config = settings()
    for name in FOLDERS:
        (HERE / name).mkdir(exist_ok=True)
    host = await build(config, run_code)
    try:
        async with saver(config) as checkpointer:
            graph, named = graphs(host, checkpointer)
            app = FastAPI(title="vasishta", exception_handlers={Refused: refused})
            # What listens hands each event to the chat that set its webhook or timer up.
            host.later(fitted(app, host, host.pool.connection, graph, named).listen())
            await armed(host, host.pool.connection)
            await registered_at_boot(host, host.pool.connection)
            host.scheduler.start()
            await uvicorn.Server(uvicorn.Config(app, host=config.address, port=config.port)).serve()
    finally:
        await close(host)


if __name__ == "__main__":
    asyncio.run(serve())
