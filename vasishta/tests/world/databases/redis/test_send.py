"""One command on a real server: its reply, its refusal, a push, the deadline and the sign-in."""

import json
import sys
from collections.abc import Awaitable
from pathlib import Path
from uuid import uuid4

import pytest
from pydantic import SecretStr
from redis.asyncio import Redis

from tests.world.databases.redis.server import SIGN_IN, client, port, served
from vasishta.config import load
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.redis.call import RedisCall
from vasishta.world.databases.redis.checks import address
from vasishta.world.databases.redis.config import RedisConfig
from vasishta.world.databases.redis.result import read
from vasishta.world.databases.redis.send import Failure, Sent, send
from vasishta.world.security.api.basic import Basic

__all__ = ["client", "port"]

HOSTS = ["127.0.0.1", "localhost"]
SHORT = Timeouts(connect_s=1, total_s=0.3)
#: A port on this machine that nothing listens on.
CLOSED = 1
#: A password the server does not take, looked for in every refusal.
WRONG = uuid4().hex


async def run(
    given: RedisConfig, command: list[str], timeouts: Timeouts | None = None, sign_in: str = SIGN_IN
) -> Sent:
    place = address(given, Basic(allowed_hosts=HOSTS), SecretStr(sign_in))
    asked = RedisCall(service="cache", command=command)
    return await send(place, asked, timeouts or Timeouts())


async def refused(running: Awaitable[Sent]) -> Refused:
    with pytest.raises(Refused) as raised:
        await running
    assert WRONG not in raised.value.message
    return raised.value


def named() -> str:
    return f"test:{uuid4().hex}"


async def test_a_value_set_is_read_back_as_it_was(port: int) -> None:
    key = named()
    written = await run(served(port), ["SET", key, "héllo", "EX", "60"])
    assert (written.reply, written.error, written.ended) == (b"OK", None, "closed")
    read = await run(served(port), ["GET", key])
    assert (read.reply, read.ended) == ("héllo".encode(), "closed")
    assert (await run(served(port), ["GET", named()])).reply is None


async def test_a_hash_comes_back_as_a_map_and_a_set_as_a_list(port: int, client: Redis) -> None:
    key = named()
    await client.hset(key, mapping={"title": "milk", "done": "0"})
    assert (await run(served(port), ["HGETALL", key])).reply == {b"title": b"milk", b"done": b"0"}
    members = named()
    await client.sadd(members, "a", "b")
    found = (await run(served(port), ["SMEMBERS", members])).reply
    assert isinstance(found, list)
    assert sorted(found) == [b"a", b"b"]


async def test_redis_refusing_the_command_is_the_answer_in_its_own_words(
    port: int, client: Redis
) -> None:
    key = named()
    await client.set(key, "text")
    wrong = await run(served(port), ["LPUSH", key, "x"])
    message = "WRONGTYPE Operation against a key holding the wrong kind of value"
    assert (wrong.reply, wrong.error) == (None, Failure(kind="WRONGTYPE", message=message))
    unknown = (await run(served(port), ["NOSUCH", "one"])).error
    assert unknown is not None
    assert unknown.kind == "ERR"
    assert unknown.message.startswith("unknown command 'NOSUCH'")


async def test_a_wrong_password_given_to_auth_is_redis_own_error(port: int) -> None:
    sent = await run(served(port), ["AUTH", "default", WRONG])
    assert sent.ended == "closed"
    assert sent.error is not None
    assert sent.error.kind == "WRONGPASS"


async def test_a_subscribe_answers_at_once_with_its_push(port: int) -> None:
    for command in ("SUBSCRIBE", "PSUBSCRIBE", "SSUBSCRIBE"):
        sent = await run(served(port), [command, "news"], SHORT)
        assert (sent.reply, sent.error, sent.ended) == (
            [command.lower().encode(), b"news", 1],
            None,
            "closed",
        )


async def test_a_user_who_may_not_ping_still_runs_a_command(port: int, client: Redis) -> None:
    user, password = uuid4().hex, uuid4().hex
    await client.acl_setuser(
        user, enabled=True, passwords=[f"+{password}"], keys=["*"], commands=["+get"]
    )
    try:
        given = f"{user}:{password}"
        sent = await run(served(port), ["GET", named()], sign_in=given)
        assert (sent.reply, sent.error, sent.ended) == (None, None, "closed")
        refused = (await run(served(port), ["PING"], sign_in=given)).error
        assert refused is not None
        assert refused.kind == "NOPERM"
    finally:
        await client.acl_deluser(user)


async def test_a_blocking_command_meets_the_deadline(port: int) -> None:
    sent = await run(served(port), ["BLPOP", named(), "0"], SHORT)
    assert (sent.reply, sent.error, sent.ended) == (None, None, "deadline")
    assert sent.elapsed_ms >= SHORT.total_s * 1000


async def test_a_long_reply_comes_back_whole_and_is_kept_as_a_file(
    port: int, client: Redis, folder: Path
) -> None:
    key = named()
    await client.rpush(key, *["x" * 1000 for _ in range(100)])
    sent = await run(served(port), ["LRANGE", key, "0", "-1"])
    assert isinstance(sent.reply, list)
    assert (len(sent.reply), sent.ended) == (100, "closed")
    config = load().model_copy(update={"files": folder})
    response = read(sent, config, 10_000)
    assert (response.reply, response.ended) == (None, "closed")
    assert response.file is not None
    kept = folder / Path(response.file.path).name
    assert json.loads(kept.read_text()) == ["x" * 1000] * 100
    assert read(sent, config, sys.maxsize).file is None


async def test_a_wrong_sign_in_a_missing_database_and_no_server_are_refused(port: int) -> None:
    wrong = await refused(run(served(port), ["PING"], sign_in=f":{WRONG}"))
    assert wrong.refusal is Refusal.CREDENTIAL_REJECTED
    missing = await refused(run(served(port, database=99), ["PING"]))
    assert missing.refusal is Refusal.CREDENTIAL_REJECTED
    assert "out of range" in missing.message
    nobody = await refused(run(served(CLOSED), ["PING"], SHORT))
    assert nobody.refusal is Refusal.UNREACHABLE
