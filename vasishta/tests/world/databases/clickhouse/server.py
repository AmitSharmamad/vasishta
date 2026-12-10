"""A real ClickHouse of the tests' own in a container, and one statement sent to it."""

import asyncio
from asyncio.subprocess import PIPE
from datetime import UTC, datetime
from functools import partial
from uuid import UUID, uuid4

import httpx
import pytest
from pydantic import SecretStr

from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.clickhouse.call import ClickhouseCall, Scalar
from vasishta.world.databases.clickhouse.checks import check
from vasishta.world.databases.clickhouse.config import ClickhouseConfig
from vasishta.world.databases.clickhouse.send import Sent, send
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.auth import Auth

IMAGE = "clickhouse/clickhouse-server:25.8"
USER = "default"
PASSWORD = uuid4().hex
#: In memory, so that nothing is left on the disk; gone with the container.
RUN = (
    *("run", "--rm", "--detach", "--pull", "never", "--publish", "127.0.0.1::8123"),
    *("--tmpfs", "/var/lib/clickhouse", "--env", f"CLICKHOUSE_PASSWORD={PASSWORD}", IMAGE),
)
#: Long enough for the server to start the first time on a slow machine.
READY_S = 60
PORT = pytest.StashKey[int]()
AUTH = Auth(id=UUID(int=0), kind="api", config=Basic(allowed_hosts=["127.0.0.1", "localhost"]))
CAP = 1024 * 1024


async def docker(*arguments: str) -> str:
    process = await asyncio.create_subprocess_exec("docker", *arguments, stdout=PIPE, stderr=PIPE)
    out, err = await process.communicate()
    assert process.returncode == 0, err.decode()
    return out.decode().strip()


async def ready(container: str) -> int:
    """The port on this machine, once the server behind it answers a signed-in statement."""
    port = int((await docker("port", container, "8123/tcp")).rpartition(":")[2])
    headers = {"X-ClickHouse-User": USER, "X-ClickHouse-Key": PASSWORD}
    async with httpx.AsyncClient() as client:
        for _ in range(READY_S * 4):
            try:
                answer = await client.post(
                    f"http://127.0.0.1:{port}/", headers=headers, content=b"SELECT 1"
                )
            except httpx.TransportError:
                answer = None
            if answer is not None and answer.status_code == httpx.codes.OK:
                return port
            await asyncio.sleep(0.25)
    raise AssertionError(container)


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


async def run(
    port: int,
    statement: str,
    params: dict[str, Scalar] | None = None,
    cap: int = CAP,
    timeouts: Timeouts | None = None,
) -> Sent:
    """One statement through the checks, the sign-in and the wire, as the tool sends it."""
    config = ClickhouseConfig(
        url=f"http://127.0.0.1:{port}", version="25.8", hash="", timeouts=timeouts or Timeouts()
    )
    call = ClickhouseCall(service="analytics", statement=statement, params=params or {})
    prepared = check(call, config, AUTH)
    secret = SecretStr(f"{USER}:{PASSWORD}")
    attachment = prepared.scheme.attach(secret, prepared.request, datetime.now(UTC))
    async with httpx.AsyncClient() as http:
        return await send(http, prepared, attachment, cap)
