"""A real Redis of the tests' own in a container, signed in to with a password of its own."""

import asyncio
from asyncio.subprocess import PIPE
from collections.abc import AsyncIterator
from functools import partial
from uuid import uuid4

import pytest
from pydantic import AnyUrl
from redis.asyncio import Redis
from redis.exceptions import ConnectionError as Lost

from vasishta.world.databases.redis.config import RedisConfig

IMAGE = "redis:8"
PASSWORD = uuid4().hex
#: The sign-in as the Basic credential holds it: the default user, by an empty name.
SIGN_IN = f":{PASSWORD}"
#: In memory only, so that nothing is left on the disk; gone with the container.
RUN = (
    *("run", "--rm", "--detach", "--pull", "never", "--publish", "127.0.0.1::6379", IMAGE),
    *("redis-server", "--requirepass", PASSWORD, "--save", "", "--appendonly", "no"),
)
#: How often, and how far apart, the server is asked whether it is up.
READY_TRIES = 300
READY_GAP_S = 0.1
PORT = pytest.StashKey[int]()


async def docker(*arguments: str) -> str:
    process = await asyncio.create_subprocess_exec("docker", *arguments, stdout=PIPE, stderr=PIPE)
    out, err = await process.communicate()
    assert process.returncode == 0, err.decode()
    return out.decode().strip()


def served(port: int, database: int = 0, host: str = "127.0.0.1") -> RedisConfig:
    return RedisConfig(url=AnyUrl(f"redis://{host}:{port}/{database}"), version="8", hash="h")


async def answers(port: int) -> bool:
    try:
        async with Redis(port=port, password=PASSWORD) as client:
            return bool(await client.ping())
    except Lost:
        return False


async def ready(container: str) -> int:
    """The port on this machine, once the server behind it answers a ping."""
    port = int((await docker("port", container, "6379/tcp")).rpartition(":")[2])
    for _ in range(READY_TRIES):
        if await answers(port):
            return port
        await asyncio.sleep(READY_GAP_S)
    message = f"Redis did not answer on {port}"
    raise AssertionError(message)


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
async def client(port: int) -> AsyncIterator[Redis]:
    """The server seen from outside the call being tested."""
    async with Redis(port=port, password=PASSWORD) as made:
        yield made
