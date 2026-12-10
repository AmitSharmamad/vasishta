"""The url's host held to the allowed ones, encrypted off this machine, the password unsaid."""

from uuid import UUID

import pytest
from pydantic import AnyUrl, SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.mongodb.config import MongodbConfig
from vasishta.world.databases.redis.call import RedisCall
from vasishta.world.databases.redis.checks import Address, address, check
from vasishta.world.databases.redis.config import RedisConfig
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.auth import Auth

HOSTS = ["127.0.0.1", "localhost", "::1", "cache.example.test"]
SIGN_IN = "reader:s3cret"
CALL = RedisCall(service="cache", command=["PING"])


def served(url: str) -> RedisConfig:
    return RedisConfig(url=AnyUrl(url), version="8", hash="h")


def place(url: str, sign_in: str = SIGN_IN) -> Address:
    return address(served(url), Basic(allowed_hosts=HOSTS), SecretStr(sign_in))


def refused(url: str, sign_in: str = SIGN_IN) -> Refused:
    with pytest.raises(Refused) as raised:
        place(url, sign_in)
    assert "s3cret" not in raised.value.message
    return raised.value


def test_the_url_gives_the_host_port_and_database_and_the_sign_in_the_user() -> None:
    one = place("redis://Cache.example.test:7000/3")
    assert (one.host, one.port, one.username, one.database) == (
        "cache.example.test",
        7000,
        "reader",
        3,
    )
    assert one.password == SecretStr("s3cret")
    bare = place("redis://localhost", ":")
    assert (bare.port, bare.username, bare.password, bare.database) == (6379, None, None, 0)


def test_off_this_machine_the_wire_is_encrypted() -> None:
    assert not place("redis://localhost/").encrypted
    assert not place("redis://[::1]:6379").encrypted
    assert place("redis://cache.example.test/").encrypted


def test_a_host_the_service_does_not_allow_is_refused() -> None:
    said = refused("redis://evil.example.test/")
    assert said.refusal is Refusal.HOST_NOT_ALLOWED
    assert "evil.example.test" in said.message


def test_a_path_that_is_no_database_number_and_a_sign_in_with_no_colon_are_refused() -> None:
    assert refused("redis://localhost/one").refusal is Refusal.MALFORMED_CALL
    assert refused("redis://localhost/", "s3cret").refusal is Refusal.CREDENTIAL_MISSING


def test_only_a_redis_service_with_a_user_and_password_is_called() -> None:
    config = served("redis://localhost/0")
    basic = Basic(allowed_hosts=HOSTS)
    called = check(CALL, config, Auth(id=UUID(int=0), kind="api", config=basic))
    assert called == (config, basic)
    others = [
        (MongodbConfig(version="7", hash="h"), basic),
        (config, Connection(allowed_hosts=HOSTS)),
    ]
    for given, scheme in others:
        with pytest.raises(Refused) as raised:
            check(CALL, given, Auth(id=UUID(int=0), kind="api", config=scheme))
        assert raised.value.refusal is Refusal.MALFORMED_CALL
