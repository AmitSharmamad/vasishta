"""A real MySQL of the tests' own in a container, a database of each test's own, and a runner."""

import asyncio
from asyncio.subprocess import PIPE
from collections.abc import Iterator
from contextlib import closing
from functools import partial
from uuid import uuid4

import pymysql
import pytest
from pydantic import AnyUrl, SecretStr

from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.mysql.call import MysqlCall, Scalar
from vasishta.world.databases.mysql.checks import address
from vasishta.world.databases.mysql.config import MysqlConfig
from vasishta.world.databases.mysql.send import Sent, send

IMAGE = "mysql:8.4"
PASSWORD = uuid4().hex
#: In memory, so that nothing is left on the disk; gone with the container.
RUN = (
    *("run", "--rm", "--detach", "--pull", "never", "--publish", "127.0.0.1::3306"),
    *("--tmpfs", "/var/lib/mysql", "--env", f"MYSQL_ROOT_PASSWORD={PASSWORD}", IMAGE),
)
#: MySQL sets itself up once before it listens; on a busy machine that takes a while.
READY_S = 180
#: A name that leads to this machine and is not on the list of its names.
OUTSIDE = "0"
HOSTS = ["127.0.0.1", "localhost", OUTSIDE]
CAP = 1024 * 1024
PORT = pytest.StashKey[int]()
TABLES = (
    "CREATE TABLE {0}.lists (id int PRIMARY KEY, name text NOT NULL) COMMENT 'Lists of tasks.'",
    (
        "CREATE TABLE {0}.tasks (id int PRIMARY KEY, title text COMMENT 'In a few words.', "
        "list_id int, FOREIGN KEY (list_id) REFERENCES {0}.lists (id)) "
        "COMMENT 'What is to be done.'"
    ),
    "INSERT INTO {0}.tasks (id, title) VALUES (0, 'task 0'), (1, 'task 1'), (2, 'task 2')",
)


async def docker(*arguments: str) -> str:
    process = await asyncio.create_subprocess_exec("docker", *arguments, stdout=PIPE, stderr=PIPE)
    out, err = await process.communicate()
    assert process.returncode == 0, err.decode()
    return out.decode().strip()


def string(port: int, database: str = "", *, host: str = "127.0.0.1") -> str:
    """Where the service is, as its config holds it."""
    return f"mysql://{host}:{port}/{database}"


def plain(port: int) -> pymysql.Connection:
    """A connection of the test's own, outside the call being tested."""
    return pymysql.connect(
        host="127.0.0.1", port=port, user="root", password=PASSWORD, autocommit=True
    )


async def listening(port: int) -> None:
    """Until the server takes the sign-in; it sets itself up once before it listens."""
    while True:
        try:
            await asyncio.to_thread(plain(port).close)
        except pymysql.Error:
            await asyncio.sleep(1)
        else:
            return


async def ready(container: str) -> int:
    """The port on this machine, once the server behind it takes the sign-in."""
    port = int((await docker("port", container, "3306/tcp")).rpartition(":")[2])
    async with asyncio.timeout(READY_S):
        await listening(port)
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
def database(port: int) -> Iterator[str]:
    """A database of the test's own with two tables and three tasks; dropped after it."""
    name = f"test_{uuid4().hex}"
    with closing(plain(port)) as wire:
        cursor = wire.cursor()
        cursor.execute(f"CREATE DATABASE {name}")
        for statement in TABLES:
            cursor.execute(statement.format(name))
        yield name
        cursor.execute(f"DROP DATABASE {name}")


async def run(
    statement: str,
    *params: Scalar,
    given: str,
    sign_in: str = f"root:{PASSWORD}",
    timeouts: Timeouts | None = None,
    cap: int = CAP,
) -> Sent:
    """The statement through the checks and the wire, with no service around it."""
    call = MysqlCall(service="s", statement=statement, params=list(params))
    config = MysqlConfig(url=AnyUrl(given), version="8.4", hash="h")
    placed = address(config, SecretStr(sign_in), HOSTS)
    return await send(placed, call, timeouts or Timeouts(), cap)
