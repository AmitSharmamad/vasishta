"""What bounds a gRPC call, over a real socket: the waits, the cap, a stream that breaks."""

from collections.abc import AsyncIterator
from pathlib import Path
from uuid import UUID

import pytest
from grpc import aio
from psycopg.types.json import Jsonb

from tests.agent.tools.world.test_grpc import Connection, call, failed, holding, installed
from tests.world.fakes import Embedder, host_for
from tests.world.protocols.grpc.notes import KEY, Vendor, serving
from vasishta.agent.tools.world.grpc import grpc
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal
from vasishta.world.security.encryption import Encryption

CAP = 20_000


@pytest.fixture
async def served() -> AsyncIterator[tuple[aio.Server, str]]:
    async with serving(Vendor()) as served:
        yield served


@pytest.fixture
def host(encryption: Encryption, folder: Path) -> Host:
    return host_for(Embedder().app, encryption, files=folder, body_bytes=CAP)


@pytest.fixture
async def user(host: Host, connection: Connection, served: tuple[aio.Server, str]) -> UUID:
    await installed(host, connection, served[1], KEY)
    return await holding(host, connection, "ghp_abc")


async def waits(connection: Connection, **timeouts: float) -> None:
    await connection.execute(
        "UPDATE world.services SET config = config || %s", (Jsonb({"timeouts": timeouts}),)
    )


async def test_no_answer_in_time_or_no_server_is_unreachable(
    host: Host, connection: Connection, user: UUID, served: tuple[aio.Server, str]
) -> None:
    for waiting in ({"total_s": 0.2}, {"read_s": 0.2}):
        await waits(connection, **waiting)
        refused = await failed(host, connection, user, call(message={"name": "slow"}))
        assert refused.refusal is Refusal.UNREACHABLE
    await waits(connection, connect_s=0.3)
    await served[0].stop(None)
    refused = await failed(host, connection, user, call())
    assert (refused.refusal, refused.message) == (
        Refusal.UNREACHABLE,
        "no connection within 0.3 s",
    )


async def test_a_stream_cut_short_keeps_what_arrived_and_says_why(
    host: Host, connection: Connection, user: UUID
) -> None:
    broken = await grpc(host, connection, user, call("List", message={"name": "break"}))
    assert (broken.ended, broken.status) == ("dropped", "UNAVAILABLE")
    assert broken.body == [{"name": "break"}]
    capped = [{"name": "x" * (CAP // 2)}] * 4
    cut = await grpc(host, connection, user, call("Chat", message=capped), offload=False)
    assert (cut.ended, cut.status) == ("cap", None)
    assert cut.body == capped[:2]
    await waits(connection, total_s=0.4)
    dripped = await grpc(host, connection, user, call("List", message={"name": "drip"}))
    assert (dripped.ended, dripped.status) == ("deadline", None)
    assert dripped.body == [{"name": "drip"}]
