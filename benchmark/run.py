"""One task given to the agent on a new server of its own, its trace kept, and its score."""

import asyncio
import base64
import io
import json
import os
import subprocess
import sys
import zipfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from uuid import uuid4

import httpx
import psycopg
from psycopg.sql import SQL, Identifier
from pydantic import BaseModel, JsonValue
from world.install.grader import Event, Grade, Grader, Service

from vasishta.agent.http.server import app, served
from vasishta.agent.http.users import ADMIN
from vasishta.config import load

HERE = Path(__file__).parent
SOURCE = HERE.parent / "vasishta/src/vasishta"
APPS = Path.home() / "ai/apps"
RUNS = Path.home() / ".vasishta/benchmark/runs"


class Task(BaseModel):
    name: str
    ask: str
    given: dict[str, str]
    golden: list[Service]


def run(task: Task, model: str) -> Grade:
    name = f"benchmark_{uuid4().hex[:12]}"
    with TemporaryDirectory() as folder, database(name) as dsn, sandbox(name, folder):
        os.environ["VASISHTA_DSN"] = dsn
        os.environ["VASISHTA_SANDBOX"] = name
        os.environ.update(json.loads((HERE / "world/flags.json").read_text()))
        os.chdir(folder)
        events = asyncio.run(chat(task, model))
        files = {f"/files/{file.name}": file.read_bytes() for file in Path("files").iterdir()}
    keep(f"{task.name}-{name}", model, events, files)
    trace = [Event.model_validate(event) for event in events]
    return Grader(task.golden).grade(trace, files)


@contextmanager
def database(name: str) -> Iterator[str]:
    """A new database with the server's tables, dropped after; its address."""
    live = load().dsn.get_secret_value()
    dsn = urlsplit(live)._replace(path=f"/{name}").geturl()
    with psycopg.connect(live, autocommit=True) as server:
        server.execute(SQL("CREATE DATABASE {}").format(Identifier(name)))
        try:
            with psycopg.connect(dsn) as made:
                made.execute((SOURCE / "world/init.sql").read_bytes())
                made.execute((SOURCE / "agent/init.sql").read_bytes())
            yield dsn
        finally:
            server.execute(SQL("DROP DATABASE {}").format(Identifier(name)))


@contextmanager
def sandbox(name: str, folder: str) -> Iterator[None]:
    """A new sandbox on the run's folder, removed after."""
    for part in ("files", "out", "tools"):
        (Path(folder) / part).mkdir()
    compose = ["docker", "compose", "--project-name", name, "--file", str(HERE / "compose.yaml")]
    named = {**os.environ, "NAME": name, "FOLDER": folder}
    subprocess.run([*compose, "up", "--detach"], env=named, check=True)
    try:
        yield
    finally:
        subprocess.run([*compose, "down"], env=named, check=True)


async def chat(task: Task, model: str) -> list[JsonValue]:
    """The task asked over the server's routes, each of the agent's asks answered yes; the trace."""
    built = app()
    client = httpx.AsyncClient(transport=httpx.ASGITransport(built), base_url="http://benchmark")
    async with served(built), client as http:
        await http.post("/login", json={"username": ADMIN, "password": ADMIN})
        ask = task.ask
        for word, path in task.given.items():
            name, content = handed(APPS / path)
            sent = await http.post("/files", params={"name": name}, content=content)
            ask = ask.replace("{" + word + "}", sent.json()["path"])
        turn = await http.post("/chats", json={"text": ask, "model": model})
        path = f"/chats/{turn.headers['X-Chat']}"
        while "event: ask\n" in turn.text:
            turn = await http.post(path, json={"approve": True, "model": model})
        if "event: error\n" in turn.text:
            raise SystemExit(turn.text)
        events: list[JsonValue] = (await http.get(path)).json()
        return events


def handed(path: Path) -> tuple[str, bytes]:
    """A file as it is, or a folder as one zip of its files; its name and its bytes."""
    if path.is_file():
        return path.name, path.read_bytes()
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for file in sorted(path.rglob("*")):
            if file.is_file():
                archive.writestr(file.relative_to(path).as_posix(), file.read_bytes())
    return f"{path.name}.zip", buffer.getvalue()


def keep(name: str, model: str, events: list[JsonValue], files: dict[str, bytes]) -> None:
    """The run as one file, its files in base64."""
    coded = {path: base64.b64encode(data).decode() for path, data in files.items()}
    record = {"model": model, "events": events, "files": coded}
    (RUNS / f"{name}.json").write_text(json.dumps(record, indent=1))


if __name__ == "__main__":
    name, model = sys.argv[1:]
    lines = (HERE / "world/install/tasks.jsonl").read_text().splitlines()
    tasks = {task.name: task for task in map(Task.model_validate_json, lines)}
    print(run(tasks[name], model))
