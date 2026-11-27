# ruff: noqa: INP001 -- a script beside the training code, not a module of the server
"""The server's own app on the trace maker's settings: its own database, folders and model.

    docker compose -f train/compose.yaml up -d
    uv run --project vasishta python train/serve.py

The model is `scripted.py`, reached as the server reaches any Ollama model, so nothing under
`vasishta/` is changed for it. The judge and memory injection are off; the window is on, so
every message carries its pointer. The agent, its tools and its steps are the server's, built
by the server's own functions; none of it is written again here.
"""

import asyncio
import os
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
DATABASE = "vasishta_train"
#: The trace maker's own sandbox, on this folder's files: `compose.yaml` beside this file.
SANDBOX = "vasishta-train-sandbox"
#: The live server listens on 8000 and the benchmark's on 8010.
PORT = 8020
#: Where `scripted.py` listens, and the name the server calls it by.
SCRIPTED = "http://127.0.0.1:8021"
MODEL = "ollama:scripted"
#: The window a small model is told its fill against, tokens.
WINDOW = 16_000
#: The most characters an answer may take in the window before it is kept as a file: about a
#: thousand tokens, where the server's own 16,000 would fill a quarter of a small window.
ANSWER = 4_000
#: The one sign-up this server takes: the trace maker's own user, an address no mail can reach.
ADMIN = "admin@train.example"
#: What the server keeps on disk, each under `world/` in this folder.
FOLDERS = ("files", "out", "apps")


def settings() -> Config:
    """The server's settings as its environment gives them, moved onto the trace maker's place."""
    base = load()
    dsn = urlsplit(base.dsn.get_secret_value())._replace(path=f"/{DATABASE}").geturl()
    kept = {name: HERE / "world" / name for name in FOLDERS}
    moved = {
        "dsn": SecretStr(dsn),
        "sandbox": base.sandbox.model_copy(update={"name": SANDBOX}),
        "port": PORT,
        "admin_email": ADMIN,
        "model": MODEL,
        "judge": None,
        "window": True,
        "window_tokens": WINDOW,
        "response_chars": ANSWER,
        "inject": False,
    }
    return base.model_copy(update={**kept, **moved})


async def serve() -> None:
    """The server's start sequence on these settings, until it is stopped."""
    config = settings()
    for name in FOLDERS:
        (HERE / "world" / name).mkdir(parents=True, exist_ok=True)
    # The Ollama client reads its address from here; the embedder has a setting of its own.
    os.environ["OLLAMA_HOST"] = SCRIPTED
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
