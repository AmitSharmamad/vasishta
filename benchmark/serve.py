# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""The server's own app on the benchmark's settings: its own database, sandbox and folders.

    uv run --project vasishta python benchmark/serve.py

The judge and memory injection are off; the window is on, so every result carries its id. The
agent, its tools and its steps are the server's, built by the server's own functions; none of it
is written again here.
"""

import asyncio
from pathlib import Path
from urllib.parse import urlsplit

import uvicorn
from pydantic import SecretStr
from vasishta.agent.http.server import application, run_code
from vasishta.agent.providers.langchain.agent import graphs, saver
from vasishta.config import Config, load
from vasishta.host import build, close
from vasishta.world.apps.registry import registered_at_boot
from vasishta.world.timer.scheduler import armed

HERE = Path(__file__).parent
DATABASE = "vasishta_bench"
SANDBOX = "vasishta-bench-sandbox"
#: The live server listens on 8000.
PORT = 8010
#: The one sign-up this server takes: the benchmark's own user, an address no mail can reach.
ADMIN = "admin@benchmark.example"
#: What the server keeps on disk, each in this folder: the files the sandbox reads, what a run of
#: code leaves, and the apps of installed packages.
FOLDERS = ("files", "out", "apps")


def settings() -> Config:
    """The server's settings as its environment gives them, moved onto the benchmark's own place."""
    base = load()
    dsn = urlsplit(base.dsn.get_secret_value())._replace(path=f"/{DATABASE}").geturl()
    kept = {name: HERE / name for name in FOLDERS}
    moved = {
        "dsn": SecretStr(dsn),
        "sandbox": base.sandbox.model_copy(update={"name": SANDBOX}),
        "port": PORT,
        "admin_email": ADMIN,
        "judge": None,
        "window": True,
        "inject": False,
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
            app = application(host, host.pool.connection, graph, named)
            await armed(host, host.pool.connection)
            await registered_at_boot(host, host.pool.connection)
            host.scheduler.start()
            await uvicorn.Server(uvicorn.Config(app, host=config.address, port=config.port)).serve()
    finally:
        await close(host)


if __name__ == "__main__":
    asyncio.run(serve())
