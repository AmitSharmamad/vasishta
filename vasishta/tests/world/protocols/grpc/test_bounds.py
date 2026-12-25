"""How a gRPC call ends, over a real socket: every status whole, the deadline, the cap, a break."""

import asyncio
from collections.abc import AsyncIterator
from pathlib import Path
from uuid import UUID

import grpc as official
import pytest
from grpc import aio

from tests.agent.tools.world.test_grpc import Connection, call, holding, installed
from tests.world.fakes import USER, Embedder, host_for
from tests.world.protocols.grpc.notes import KEY, PUBLIC, Context, Vendor, serving
from vasishta.agent.tools.world.grpc import grpc
from vasishta.host import Host
from vasishta.world.security.encryption import Encryption

CAP = 20_000
ERRORS = [status.name for status in official.StatusCode if status is not official.StatusCode.OK]
#: Our own code, which may name only the statuses the specification leaves to a client.
TOOL = Path(__file__).parents[4] / "src" / "vasishta" / "world" / "protocols" / "grpc"


@pytest.fixture
def vendor() -> Vendor:
    return Vendor()


@pytest.fixture
async def served(vendor: Vendor) -> AsyncIterator[tuple[aio.Server, str]]:
    async with serving(vendor) as served:
        yield served


@pytest.fixture
def host(encryption: Encryption, folder: Path) -> Host:
    return host_for(Embedder().app, encryption, files=folder, body_bytes=CAP)


@pytest.fixture
async def user(host: Host, connection: Connection, served: tuple[aio.Server, str]) -> UUID:
    await installed(host, connection, served[1], KEY)
    return await holding(host, connection, "ghp_abc")


async def test_every_error_comes_back_whole_with_its_message_hints_and_details(
    host: Host, connection: Connection, served: tuple[aio.Server, str]
) -> None:
    await installed(host, connection, served[1], PUBLIC)
    hints = {"retry-after": "7", "grpc-status-details-bin": "CAU="}
    for status in ERRORS:
        answered = await grpc(host, connection, USER, call(message={"name": status}))
        assert (answered.status, answered.reason) == (status, "said by the service")
        assert (answered.headers, answered.trailers, answered.body) == ({}, hints, None)


async def test_the_deadline_and_a_missing_server_are_statuses_of_the_client(
    host: Host, connection: Connection, user: UUID, served: tuple[aio.Server, str]
) -> None:
    late = await grpc(host, connection, user, call(message={"name": "slow"}, timeout=0.2))
    assert late.status == "DEADLINE_EXCEEDED"
    in_time = await grpc(host, connection, user, call(message={"name": "slow"}))
    assert in_time.status == "OK"
    await served[0].stop(None)
    missing = await grpc(host, connection, user, call())
    assert missing.status == "UNAVAILABLE"
    assert "Connection refused" in missing.reason


async def test_a_stream_cut_short_keeps_what_arrived_and_its_status_says_why(
    host: Host, connection: Connection, user: UUID
) -> None:
    broken = await grpc(host, connection, user, call("List", message={"name": "break"}))
    assert (broken.status, broken.reason) == ("UNAVAILABLE", "gone")
    assert broken.body == [{"name": "break"}]
    capped = [{"name": "x" * (CAP // 2)}] * 4
    cut = await grpc(host, connection, user, call("Chat", message=capped), offload=False)
    assert (cut.status, cut.body) == ("CANCELLED", capped[:2])
    drip = call("List", message={"name": "drip"}, timeout=0.4)
    dripped = await grpc(host, connection, user, drip)
    assert (dripped.status, dripped.body) == ("DEADLINE_EXCEEDED", [{"name": "drip"}])


async def refuse(_: AsyncIterator[bytes], context: Context) -> None:
    """A service that ends the call at once, before it has read a message."""
    await context.abort(official.StatusCode.RESOURCE_EXHAUSTED, "too many")


async def test_a_service_that_ends_the_call_while_we_still_send_is_heard(
    host: Host, connection: Connection
) -> None:
    server = aio.server()
    chat: official.RpcMethodHandler[bytes, bytes]
    chat = official.stream_stream_rpc_method_handler(refuse)
    handler = official.method_handlers_generic_handler("notes.Notes", {"Chat": chat})
    server.add_generic_rpc_handlers((handler,))
    port = server.add_insecure_port("127.0.0.1:0")
    await server.start()
    await installed(host, connection, f"http://127.0.0.1:{port}", PUBLIC)
    for messages in ([{"name": "a"}], [{"name": "x" * 1000}] * 300):
        for _ in range(10):
            ended = await grpc(host, connection, USER, call("Chat", message=messages))
            assert (ended.status, ended.reason) == ("RESOURCE_EXHAUSTED", "too many")
    await server.stop(None)


async def test_a_call_that_is_stopped_ends_at_the_service_too(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    slow = grpc(host, connection, user, call(message={"name": "slow"}))
    waiting = asyncio.create_task(slow)
    await vendor.busy.wait()
    waiting.cancel()
    with pytest.raises(asyncio.CancelledError):
        await waiting
    await asyncio.wait_for(vendor.left.wait(), vendor.slow_s / 2)


async def test_the_two_rows_of_the_status_table_that_are_left_to_the_client(
    host: Host, connection: Connection, user: UUID
) -> None:
    for name, count in (("none", 0), ("two", 2)):
        answered = await grpc(host, connection, user, call(message={"name": name}))
        assert (answered.status, answered.body) == ("UNIMPLEMENTED", None)
        assert answered.reason == f"{count} replies from a method that gives one"
        many = await grpc(host, connection, user, call("List", message={"name": name}))
        assert many.status == "OK"
    unread = await grpc(host, connection, user, call(message={"name": "unreadable"}))
    assert (unread.status, unread.body) == ("INTERNAL", None)
    assert "notes.Note" in unread.reason


def test_the_tool_names_no_status_but_those_two_rows() -> None:
    code = "".join(file.read_text() for file in TOOL.glob("*.py"))
    named = {status.name for status in official.StatusCode if f"StatusCode.{status.name}" in code}
    assert named == {"OK", "UNIMPLEMENTED", "INTERNAL"}
