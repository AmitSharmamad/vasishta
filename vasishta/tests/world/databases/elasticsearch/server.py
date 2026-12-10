"""A real Elasticsearch of the tests' own in a container, and a server that stalls or hangs up."""

import asyncio
import time
from asyncio.subprocess import PIPE
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime
from functools import partial
from uuid import uuid4

import httpx
import pytest
from pydantic import SecretStr

from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.elasticsearch.call import ElasticsearchCall
from vasishta.world.databases.elasticsearch.checks import check
from vasishta.world.databases.elasticsearch.config import ElasticsearchConfig
from vasishta.world.databases.elasticsearch.send import Sent, send
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.key import Key
from vasishta.world.security.auth import Auth

IMAGE = "elasticsearch:8.19.0"
USER = "elastic"
PASSWORD = uuid4().hex
#: One node, signed in over plain http, since it answers on this machine only.
RUN = (
    *("run", "--rm", "--detach", "--pull", "never", "--publish", "127.0.0.1::9200"),
    *("--env", "discovery.type=single-node", "--env", "xpack.security.enabled=true"),
    *("--env", "xpack.security.http.ssl.enabled=false", "--env", f"ELASTIC_PASSWORD={PASSWORD}"),
    *("--env", "ES_JAVA_OPTS=-Xms512m -Xmx512m", IMAGE),
)
#: A cold node takes most of a minute to start on this machine.
READY_S = 180
PORT = pytest.StashKey[int]()
BASIC = SecretStr(f"{USER}:{PASSWORD}")
HOSTS = ["127.0.0.1", "localhost"]
CAP = 1024 * 1024
SIGNED = Basic(allowed_hosts=HOSTS)
WAITS = Timeouts()


async def docker(*arguments: str) -> str:
    process = await asyncio.create_subprocess_exec("docker", *arguments, stdout=PIPE, stderr=PIPE)
    out, err = await process.communicate()
    assert process.returncode == 0, err.decode()
    return out.decode().strip()


async def healthy(port: int) -> bool:
    url = f"http://127.0.0.1:{port}/_cluster/health"
    try:
        async with httpx.AsyncClient(auth=(USER, PASSWORD)) as client:
            answer = await client.get(url, params={"wait_for_status": "yellow", "timeout": "1s"})
    except httpx.TransportError:
        return False
    return answer.status_code == httpx.codes.OK


async def ready(container: str) -> int:
    """The port on this machine, once the node behind it takes the sign-in."""
    port = int((await docker("port", container, "9200/tcp")).rpartition(":")[2])
    until = time.monotonic() + READY_S
    while not await healthy(port):
        assert time.monotonic() < until, "Elasticsearch did not start"
        await asyncio.sleep(1)
    return port


def remove(container: str) -> None:
    asyncio.run(docker("rm", "--force", container))


@pytest.fixture(scope="session")
def port(request: pytest.FixtureRequest) -> int:
    """One node for the whole run, whichever file asks first; removed when the run ends."""
    kept = request.config.stash
    if PORT not in kept:
        container = asyncio.run(docker(*RUN))
        request.config.add_cleanup(partial(remove, container))
        kept[PORT] = asyncio.run(ready(container))
    return kept[PORT]


@pytest.fixture
async def index(port: int) -> AsyncIterator[str]:
    """An index of the test's own with three tasks, seen from outside the call being tested."""
    name = f"test_{uuid4().hex}"
    base = f"http://127.0.0.1:{port}/{name}"
    async with httpx.AsyncClient(auth=(USER, PASSWORD)) as client:
        for at in range(3):
            await client.put(f"{base}/_doc/{at}", json={"title": f"task {at}"})
        await client.post(f"{base}/_refresh")
        yield name
        await client.delete(base)


async def run(
    port: int,
    call: ElasticsearchCall,
    scheme: Key | Basic = SIGNED,
    secret: SecretStr = BASIC,
    timeouts: Timeouts = WAITS,
) -> Sent:
    """The call as the tool makes it, through check, the sign-in and send."""
    config = ElasticsearchConfig(
        url=f"http://127.0.0.1:{port}", version="8", hash="", timeouts=timeouts
    )
    prepared = check(call, config, Auth(id=uuid4(), kind="api", config=scheme))
    attachment = prepared.scheme.attach(secret, prepared.request, datetime.now(UTC))
    async with httpx.AsyncClient(follow_redirects=False) as http:
        return await send(http, prepared.request, attachment, prepared.timeouts, CAP)


@dataclass
class Stall:
    """Sends the head and `said` of a longer answer, then holds the line or, with `drops`, hangs up.

    With `said` none it never answers at all.
    """

    said: bytes | None = b'{"hits": '
    drops: bool = False
    head: bytes = b"HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: 1000\r\n"
    writers: list[asyncio.StreamWriter] = field(default_factory=list)

    async def serve(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        self.writers.append(writer)
        await reader.read(65536)
        if self.said is not None:
            writer.write(self.head + b"\r\n" + self.said)
            await writer.drain()
        if not self.drops:
            await reader.read(65536)
        writer.close()


@asynccontextmanager
async def stalling(stall: Stall) -> AsyncIterator[int]:
    """The port the stalling server answers on."""
    server = await asyncio.start_server(stall.serve, "127.0.0.1", 0)
    try:
        yield server.sockets[0].getsockname()[1]
    finally:
        server.close()
        for writer in stall.writers:
            writer.close()
