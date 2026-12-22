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
from world.install import grader as install
from world.uninstall import grader as uninstall
from world.update import grader as update

from vasishta.agent.http.server import app, run_code, served
from vasishta.agent.http.users import ADMIN
from vasishta.config import load
from vasishta.host import build, close
from vasishta.world.packages.manifest import ServiceFile, parsed
from vasishta.world.services.publish import publish

HERE = Path(__file__).parent
SOURCE = HERE.parent / "vasishta/src/vasishta"
APPS = Path.home() / "ai/apps"
RUNS = Path.home() / ".vasishta/benchmark/runs"
type Grader = type[install.Grader | uninstall.Grader | update.Grader]
type Grade = install.Grade | uninstall.Grade | update.Grade

#: Each tool's grader, by the tool's name.
GRADERS: dict[str, Grader] = {
    "install": install.Grader,
    "uninstall": uninstall.Grader,
    "update": update.Grader,
}


class Start(BaseModel):
    """A service in place before the ask: an app's own service file, changed as said here."""

    file: str
    #: The operations left out of it.
    without: list[str] = []
    #: The operations whose hitl is turned the other way.
    turned: list[str] = []

    def read(self) -> ServiceFile:
        whole = parsed(ServiceFile, (APPS / self.file).read_bytes(), "the service file")
        kept = [one for one in whole.documents if one.key not in self.without]
        documents = [
            one.model_copy(update={"hitl": not one.hitl}) if one.key in self.turned else one
            for one in kept
        ]
        return whole.model_copy(update={"documents": documents})


class Task(BaseModel):
    name: str
    ask: str
    given: dict[str, str]
    installed: dict[str, Start] = {}
    golden: list[install.Service]


def run(tool: str, task: Task, model: str) -> Grade:
    name = f"benchmark_{uuid4().hex[:12]}"
    with TemporaryDirectory() as folder, database(name) as dsn, sandbox(name, folder):
        os.environ["VASISHTA_DSN"] = dsn
        os.environ["VASISHTA_SANDBOX"] = name
        os.environ.update(json.loads((HERE / "world/flags.json").read_text()))
        os.chdir(folder)
        events = asyncio.run(chat(task, model))
        files = {f"/files/{file.name}": file.read_bytes() for file in Path("files").iterdir()}
    keep(f"{task.name}-{name}", model, events, files)
    trace = [install.Event.model_validate(event) for event in events]
    return GRADERS[tool](task.golden).grade(trace, files)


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


async def placed(task: Task) -> None:
    """The task's services written before the ask, as the server's own install writes them."""
    host = await build(load(), run_code)
    try:
        async with host.pool.connection() as connection:
            for name, start in task.installed.items():
                file = start.read()
                await publish(host, connection, name, file.config.tool, file.model_dump_json())
    finally:
        await close(host)


async def chat(task: Task, model: str) -> list[JsonValue]:
    """The task asked over the server's routes, asks answered yes, sign-ins no; the trace."""
    await placed(task)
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
        while "event: ask\n" in turn.text or "event: signin\n" in turn.text:
            approve = "event: ask\n" in turn.text
            turn = await http.post(path, json={"approve": approve, "model": model})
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
    tool, name, model = sys.argv[1:]
    lines = (HERE / f"world/{tool}/tasks.jsonl").read_text().splitlines()
    tasks = {task.name: task for task in map(Task.model_validate_json, lines)}
    print(run(tool, tasks[name], model))
