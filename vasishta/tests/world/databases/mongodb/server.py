"""A real MongoDB of the tests' own in a container, and a relay that can lose its answers."""

import asyncio
from asyncio.subprocess import PIPE
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from functools import partial
from uuid import uuid4

import pytest
from pymongo import AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase

Kept = dict[str, object]

IMAGE = "mongo:7"
USER = "root"
PASSWORD = uuid4().hex
#: In memory, so that nothing is left on the disk; gone with the container.
RUN = (
    *("run", "--rm", "--detach", "--pull", "never", "--publish", "127.0.0.1::27017"),
    *("--tmpfs", "/data/db", "--tmpfs", "/data/configdb"),
    *("--env", f"MONGO_INITDB_ROOT_USERNAME={USER}"),
    *("--env", f"MONGO_INITDB_ROOT_PASSWORD={PASSWORD}", IMAGE),
)
READY_MS = 60_000
PORT = pytest.StashKey[int]()


async def docker(*arguments: str) -> str:
    process = await asyncio.create_subprocess_exec("docker", *arguments, stdout=PIPE, stderr=PIPE)
    out, err = await process.communicate()
    assert process.returncode == 0, err.decode()
    return out.decode().strip()


def string(port: int, database: str = "", password: str = PASSWORD, host: str = "127.0.0.1") -> str:
    return f"mongodb://{USER}:{password}@{host}:{port}/{database}?authSource=admin"


async def ready(container: str) -> int:
    """The port on this machine, once the server behind it takes the sign-in."""
    port = int((await docker("port", container, "27017/tcp")).rpartition(":")[2])
    async with AsyncMongoClient[Kept](string(port), serverSelectionTimeoutMS=READY_MS) as client:
        await client.admin.command("ping")
    return port


def remove(container: str) -> None:
    asyncio.run(docker("rm", "--force", container))


@pytest.fixture(scope="session")
def port(request: pytest.FixtureRequest) -> int:
    """One server for the whole run, whichever file asks first; removed when the run ends."""
    kept = request.config.stash
    if PORT not in kept:
        container = asyncio.run(docker(*RUN))
        request.config.add_cleanup(partial(remove, container))
        kept[PORT] = asyncio.run(ready(container))
    return kept[PORT]


@pytest.fixture
async def database(port: int) -> AsyncIterator[AsyncDatabase[Kept]]:
    """A database of the test's own with three tasks, seen from outside the call being tested."""
    async with AsyncMongoClient[Kept](string(port)) as client:
        made = client[f"test_{uuid4().hex}"]
        await made.tasks.insert_many([{"_id": at, "title": f"task {at}"} for at in range(3)])
        yield made
        await client.drop_database(made)


@dataclass
class Relay:
    """Passes bytes to the database and back, until a command holds the mark.

    That one still goes through; its answer does not, and `drops` closes the connection too.
    """

    port: int
    mark: bytes = b"unheard"
    drops: bool = False
    heard: bytes = b""
    marked: asyncio.Event = field(default_factory=asyncio.Event)
    writers: list[asyncio.StreamWriter] = field(default_factory=list)

    async def out(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        while data := await reader.read(65536):
            self.heard += data
            writer.write(data)
            if self.mark in data:
                self.marked.set()
        writer.close()

    async def back(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        while data := await reader.read(65536):
            if not self.marked.is_set():
                writer.write(data)
            elif self.drops:
                break
        writer.close()

    async def serve(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        answers, database = await asyncio.open_connection("127.0.0.1", self.port)
        self.writers += [writer, database]
        await asyncio.gather(
            self.out(reader, database), self.back(answers, writer), return_exceptions=True
        )


@asynccontextmanager
async def relaying(relay: Relay) -> AsyncIterator[int]:
    """The port that leads to the database through the relay."""
    server = await asyncio.start_server(relay.serve, "127.0.0.1", 0)
    try:
        yield server.sockets[0].getsockname()[1]
    finally:
        server.close()
        for writer in relay.writers:
            writer.close()
