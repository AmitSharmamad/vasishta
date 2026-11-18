"""Where the benchmark lives: its own database, folders and sandbox; the world with all else off."""

import os
from pathlib import Path
from uuid import UUID

from pydantic import SecretStr

import vasishta.config
from vasishta.config import Config

HERE = Path(__file__).resolve().parents[1]
#: What the sandbox opens read-only, and where a run of code leaves its files: this folder's own.
FILES = HERE / "files"
OUT = HERE / "out"
RUNS = HERE / "runs"
#: Where a package's app would be unpacked or removed: this folder's own, never the repository's.
APPS = HERE / "apps"
#: Each vendor's file as it was last pulled: what a set-up is graded against.
TRUTH = HERE / "truth"
#: What the agent finds in its files to write a package by: the shape as the server's own
#: models state it; beside it sits the engine's package, a real one.
SHAPE = "package.shape.json"
#: The frozen words the agent is told.
INSTRUCTIONS = HERE / "instructions.md"
#: The database every set-up lands in, made beside the server's own; nothing here ever drops it.
DATABASE = "vasishta_benchmark"
#: The container this folder's compose.yaml keeps running.
SANDBOX = "vasishta-benchmark-sandbox"
#: The one user every set-up runs for: with no memory and no log, nothing carries between runs.
USER = UUID("00000000-0000-4000-8000-0000be4c4a2c")
EMAIL = "benchmark@example.test"
#: The web engine every set-up reads the web through: installed and pinned before any run.
ENGINE = "tinyfish"
#: What apps/build.ts lists of every package it built: the engine's file is named there.
CATALOG = HERE.parent / "apps" / "dist" / "catalog.json"

#: The server asks for a model key even when a scripted model plays; a blank one gets a
#: placeholder that no call sends, and a real key in the .env wins.
vasishta.config.dotenv()
os.environ.setdefault("VASISHTA_MODEL_KEY", "unset")


def named(dsn: str, database: str) -> str:
    """The same server, another database; whatever options the address carries are kept."""
    head, _, tail = dsn.rpartition("/")
    _, mark, options = tail.partition("?")
    return f"{head}/{database}{mark}{options}"


def settings(model: str | None = None) -> Config:
    """The server's config on the benchmark's own place; the judge, window and injection off."""
    base = vasishta.config.load()
    updates: dict[str, object] = {
        "dsn": SecretStr(named(base.dsn.get_secret_value(), DATABASE)),
        "judge": None,
        "window": False,
        "inject": False,
        "files": FILES,
        "out": OUT,
        "apps": APPS,
        "sandbox": base.sandbox.model_copy(update={"name": SANDBOX}),
    }
    if model is not None:
        updates["model"] = model
    return base.model_copy(update=updates)
