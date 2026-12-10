"""The service's address held to its hosts, its sign-in whole, and the password never repeated."""

from uuid import UUID

import pytest
from pydantic import AnyUrl, SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.mysql.call import MysqlCall
from vasishta.world.databases.mysql.checks import Address, address, check
from vasishta.world.databases.mysql.config import MysqlConfig
from vasishta.world.databases.sqlite.config import SqliteConfig
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.public import Public
from vasishta.world.security.auth import Auth

HOSTS = ["127.0.0.1", "localhost", "db.example.test"]
SIGN_IN = "reader:s3:cret"
CALL = MysqlCall(service="shop", statement="SELECT 1")


def config(url: str) -> MysqlConfig:
    return MysqlConfig(url=AnyUrl(url), version="8.4", hash="h")


def place(url: str, sign_in: str = SIGN_IN) -> Address:
    return address(config(url), SecretStr(sign_in), HOSTS)


def refused(url: str, sign_in: str = SIGN_IN) -> Refused:
    with pytest.raises(Refused) as raised:
        place(url, sign_in)
    assert "s3:cret" not in raised.value.message
    return raised.value


def test_the_address_comes_from_the_config_and_the_sign_in_from_the_secret() -> None:
    given = place("mysql://db.example.test:3307/shop")
    assert (given.host, given.port, given.user, given.database) == (
        "db.example.test",
        3307,
        "reader",
        "shop",
    )
    assert given.password.get_secret_value() == "s3:cret"
    bare = place("mysql://localhost", "reader:")
    assert (bare.port, bare.user, bare.database) == (3306, "reader", None)
    assert bare.password.get_secret_value() == ""


def test_every_host_must_be_allowed() -> None:
    wrong = refused("mysql://evil.test/shop")
    assert wrong.refusal is Refusal.HOST_NOT_ALLOWED
    assert wrong.message == "evil.test is not a host this service allows"


def test_a_sign_in_that_cannot_be_used_refuses_without_repeating_it() -> None:
    missing = refused("mysql://localhost/shop", "reader")
    assert (missing.refusal, missing.message) == (
        Refusal.CREDENTIAL_MISSING,
        "a basic credential is user:password",
    )
    nobody = refused("mysql://localhost/shop", ":s3:cret")
    assert (nobody.refusal, nobody.message) == (
        Refusal.CREDENTIAL_REJECTED,
        "the sign-in must name its user",
    )


def test_only_a_mysql_service_with_a_user_and_password_is_called() -> None:
    allowed = Basic(allowed_hosts=HOSTS)
    mysql = config("mysql://localhost/shop")
    assert check(CALL, mysql, Auth(id=UUID(int=0), kind="api", config=allowed)) == (mysql, allowed)
    other = SqliteConfig(version="3", hash="h")
    with pytest.raises(Refused, match="shop is not a MySQL database"):
        check(CALL, other, Auth(id=UUID(int=0), kind="api", config=allowed))
    public = Public(allowed_hosts=HOSTS)
    with pytest.raises(Refused, match="shop has no user and password sign-in"):
        check(CALL, mysql, Auth(id=UUID(int=0), kind="api", config=public))
