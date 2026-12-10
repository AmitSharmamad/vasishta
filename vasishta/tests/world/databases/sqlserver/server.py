"""A real SQL Server of the tests' own in a container, and a statement run as the tool would."""

import asyncio
import time
from asyncio.subprocess import PIPE
from functools import partial
from uuid import uuid4

import mssql_python
import pytest
from pydantic import SecretStr

from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.sqlserver.call import Scalar, SqlserverCall
from vasishta.world.databases.sqlserver.checks import Address, address
from vasishta.world.databases.sqlserver.config import SqlserverConfig
from vasishta.world.databases.sqlserver.send import Sent, send

IMAGE = "mcr.microsoft.com/mssql/server:2022-latest"
#: Upper and lower letters and digits, as the server asks of the password it is started with.
PASSWORD = f"A{uuid4().hex}"
#: Built for Intel only; on an Arm machine it runs under emulation, and so starts slowly.
RUN = (
    *("run", "--rm", "--detach", "--pull", "never", "--platform", "linux/amd64"),
    *("--publish", "127.0.0.1::1433", "--env", "ACCEPT_EULA=Y"),
    *("--env", f"MSSQL_SA_PASSWORD={PASSWORD}", IMAGE),
)
READY_S = 180
PORT = pytest.StashKey[int]()
ALLOWED = ["127.0.0.1", "localhost"]
CAP = 1024 * 1024


async def docker(*arguments: str) -> str:
    process = await asyncio.create_subprocess_exec("docker", *arguments, stdout=PIPE, stderr=PIPE)
    out, err = await process.communicate()
    assert process.returncode == 0, err.decode()
    return out.decode().strip()


def string(port: int, password: str = PASSWORD, database: str = "master") -> str:
    return f"Server=127.0.0.1,{port};Database={database};UID=sa;PWD={password};Encrypt=no"


def addressed(port: int, password: str = PASSWORD, database: str = "master") -> Address:
    """The server as a service's config and sign-in name it, through the tool's own check."""
    config = SqlserverConfig(url=f"mssql://127.0.0.1:{port}/{database}", version="2022", hash="h")
    return address(config, SecretStr(f"sa:{password}"), ALLOWED)


def ready(container: str) -> int:
    """The port on this machine, once the server behind it takes the sign-in."""
    port = int(asyncio.run(docker("port", container, "1433/tcp")).rpartition(":")[2])
    until = time.monotonic() + READY_S
    while True:
        try:
            mssql_python.connect(string(port), timeout=5).close()
        except mssql_python.Error:
            assert time.monotonic() < until, "SQL Server did not take a sign-in in time"
            time.sleep(1)
        else:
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
        kept[PORT] = ready(container)
    return kept[PORT]


async def run(
    port: int,
    statement: str,
    *params: Scalar,
    timeouts: Timeouts | None = None,
    cap: int = CAP,
    database: str = "master",
) -> Sent:
    """One statement through the tool's own checks and wire, as the sign-in sa."""
    call = SqlserverCall(service="sales", statement=statement, params=list(params))
    return await send(call, addressed(port, database=database), timeouts or Timeouts(), cap)
