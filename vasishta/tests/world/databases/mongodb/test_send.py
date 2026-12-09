"""One command on a real server: how it ends in time, out of time, cut off and cancelled."""

import asyncio
from collections.abc import Awaitable

import pytest
from bson import decode
from pydantic import JsonValue, SecretStr
from pymongo.asynchronous.database import AsyncDatabase

from tests.world.databases.mongodb.server import (
    PASSWORD,
    Kept,
    Relay,
    database,
    port,
    relaying,
    string,
)
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.mongodb.call import MongodbCall
from vasishta.world.databases.mongodb.checks import address
from vasishta.world.databases.mongodb.send import GRACE_S, Sent, send

__all__ = ["database", "port"]

Database = AsyncDatabase[Kept]
Command = dict[str, JsonValue]

#: A name that leads to this machine and is not on the list of its names.
OUTSIDE = "0"
HOSTS = ["127.0.0.1", "localhost", OUTSIDE]
CAP = 1024 * 1024
SHORT = Timeouts(connect_s=1, total_s=0.3)
SLOW: Command = {"find": "tasks", "filter": {"$where": "sleep(400); return true"}}
UNHEARD: Command = {"insert": "tasks", "documents": [{"_id": "unheard"}]}


async def run(
    given: str, command: Command, timeouts: Timeouts | None = None, cap: int = CAP
) -> Sent:
    place = address(SecretStr(given), HOSTS, None)
    asked = MongodbCall(service="shop", command=command)
    return await send(place, asked, timeouts or Timeouts(), cap)


async def refused(running: Awaitable[Sent]) -> Refused:
    with pytest.raises(Refused) as raised:
        await running
    assert PASSWORD not in raised.value.message
    return raised.value


def reply(sent: Sent) -> dict[str, object]:
    assert sent.reply is not None
    return decode(sent.reply)


async def test_a_cursor_is_followed_to_its_end_and_a_limit_is_kept(
    port: int, database: Database
) -> None:
    await database.many.insert_many([{"_id": at} for at in range(500)])
    cases: list[tuple[Command, int]] = [
        ({"find": "many"}, 500),
        ({"find": "many", "batchSize": 0}, 500),
        ({"find": "many", "batchSize": 7, "limit": 20}, 20),
        ({"find": "many", "batchSize": 7, "singleBatch": True}, 7),
        ({"aggregate": "many", "pipeline": [], "cursor": {"batchSize": 2}}, 500),
        ({"find": "none"}, 0),
    ]
    for command, count in cases:
        sent = await run(string(port, database.name), command)
        assert (len(sent.documents or []), sent.ended, sent.reply) == (count, "closed", None)


async def test_a_read_stops_at_the_cap_and_leaves_no_cursor_open(
    port: int, database: Database
) -> None:
    await database.many.insert_many([{"_id": at, "text": "x" * 1000} for at in range(500)])
    sent = await run(string(port, database.name), {"find": "many", "batchSize": 5}, cap=10_000)
    assert (len(sent.documents or []), sent.ended) == (10, "cap")
    status = await database.command("serverStatus")
    assert status["metrics"]["cursor"]["open"]["total"] == 0


async def test_documents_that_came_before_the_answer_was_cut_off_are_kept(
    port: int, database: Database
) -> None:
    await database.create_collection("log", capped=True, size=10_000)
    await database.log.insert_many([{"_id": 1}, {"_id": 2}])
    endless: Command = {"find": "log", "tailable": True, "awaitData": True}
    sent = await run(string(port, database.name), endless, SHORT)
    assert [decode(one) for one in sent.documents or []] == [{"_id": 1}, {"_id": 2}]
    assert (sent.ended, sent.reply) == ("deadline", None)
    await database.many.insert_many([{"_id": at} for at in range(10)])
    async with relaying(Relay(port, mark=b"getMore", drops=True)) as through:
        sent = await run(string(through, database.name), {"find": "many", "batchSize": 5})
    assert (len(sent.documents or []), sent.ended) == (5, "dropped")


async def test_the_database_stops_at_the_deadline_or_sooner_where_the_call_says(
    port: int, database: Database
) -> None:
    sooner: Command = {**SLOW, "maxTimeMS": 100}
    for command, timeouts in ((SLOW, SHORT), (sooner, Timeouts())):
        sent = await run(string(port, database.name), command, timeouts)
        assert (reply(sent)["code"], sent.documents) == (50, None)


async def test_a_change_whose_answer_is_lost_may_have_been_made_and_is_never_sent_again(
    port: int, database: Database
) -> None:
    relay = Relay(port, drops=True)
    async with relaying(relay) as through:
        said = await refused(run(string(through, database.name), UNHEARD, SHORT))
    assert said.refusal is Refusal.UNREACHABLE
    assert "lost" in said.message
    assert "may or may not have been carried out" in said.message
    assert relay.heard.count(b"documents") == 1
    assert await database.tasks.count_documents({"_id": "unheard"}) == 1


async def test_silence_past_the_deadline_is_unreachable(port: int, database: Database) -> None:
    started = asyncio.get_running_loop().time()
    commands: list[Command] = [UNHEARD, {"find": "unheard"}]
    for command in commands:
        async with relaying(Relay(port)) as through:
            said = await refused(run(string(through, database.name), command, SHORT))
        assert said.refusal is Refusal.UNREACHABLE
        assert "deadline" in said.message
    most = 2 * (SHORT.total_s + GRACE_S + 2 * SHORT.connect_s)
    assert asyncio.get_running_loop().time() - started < most


async def test_a_command_larger_than_the_server_takes_is_not_sent(port: int) -> None:
    command: Command = {"find": "tasks", "filter": {"title": "x" * 17 * CAP}}
    said = await refused(run(string(port, "shop"), command))
    assert (said.refusal, "too large" in said.message) == (Refusal.MALFORMED_CALL, True)


async def test_a_cancelled_call_closes_its_connection(port: int, database: Database) -> None:
    relay = Relay(port, mark=b"sleep")
    async with relaying(relay) as through:
        waits = Timeouts(connect_s=1)
        running = asyncio.create_task(run(string(through, database.name), SLOW, waits))
        await relay.marked.wait()
        running.cancel()
        with pytest.raises(asyncio.CancelledError):
            await running
        for writer in relay.writers:
            await asyncio.wait_for(writer.wait_closed(), 5)


async def test_no_server_a_rejected_sign_in_and_a_denied_command_are_told_apart(
    port: int, database: Database
) -> None:
    ping: Command = {"ping": 1}
    for nowhere in (string(1, "shop"), "mongodb://localhost:1,127.0.0.1:1/shop"):
        assert (await refused(run(nowhere, ping, SHORT))).refusal is Refusal.UNREACHABLE
    wrong = await refused(run(string(port, "shop", PASSWORD[1:]), ping))
    assert wrong.refusal is Refusal.CREDENTIAL_REJECTED
    unsigned = f"mongodb://127.0.0.1:{port}/{database.name}"
    assert reply(await run(unsigned, {"find": "tasks"}))["codeName"] == "Unauthorized"


async def test_off_this_machine_nothing_is_said_before_the_wire_is_encrypted(port: int) -> None:
    for option in ("tls=false", "ssl=false", "appName=x"):
        relay = Relay(port)
        async with relaying(relay) as through:
            outside = f"{string(through, 'shop', host=OUTSIDE)}&{option}"
            said = await refused(run(outside, {"ping": 1}, SHORT))
        assert said.refusal is Refusal.UNREACHABLE
        assert "encrypted" in said.message
        assert relay.heard.startswith(b"\x16\x03")
        assert b"hello" not in relay.heard
