"""The driver's string is made from the config and user:password, to an allowed host only."""

from uuid import UUID

import pytest
from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.sqlite.config import SqliteConfig
from vasishta.world.databases.sqlserver.call import SqlserverCall
from vasishta.world.databases.sqlserver.checks import address, check
from vasishta.world.databases.sqlserver.config import SqlserverConfig
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.public import Public
from vasishta.world.security.auth import Auth

ALLOWED = ["localhost", "127.0.0.1", "db.example.test"]
CALL = SqlserverCall(service="sales", statement="SELECT 1")
#: A user and password, as the Basic sign-in stores them.
SIGN_IN = "u:p"


def config(url: str) -> SqlserverConfig:
    return SqlserverConfig(url=url, version="2022", hash="h")


def given(url: str, secret: str = SIGN_IN) -> str:
    return address(config(url), SecretStr(secret), ALLOWED).string.get_secret_value()


def refused(url: str, secret: str = SIGN_IN) -> Refused:
    with pytest.raises(Refused) as raised:
        address(config(url), SecretStr(secret), ALLOWED)
    return raised.value


def test_off_this_machine_the_wire_is_encrypted_and_on_it_it_is_not() -> None:
    assert given("mssql://db.example.test/sales") == (
        "Server={tcp:db.example.test,1433};UID={u};PWD={p};Authentication={SqlPassword};"
        "Encrypt={yes};Database={sales}"
    )
    assert given("mssql://127.0.0.1:1500") == (
        "Server={tcp:127.0.0.1,1500};UID={u};PWD={p};Authentication={SqlPassword};Encrypt={no}"
    )


def test_a_password_is_read_whole_whatever_it_holds() -> None:
    assert "PWD={a}}b;c=d:e}" in given("mssql://localhost", "u:a}b;c=d:e")


def test_a_host_the_service_does_not_allow_is_refused() -> None:
    failure = refused("mssql://evil.test/sales")
    assert failure.refusal is Refusal.HOST_NOT_ALLOWED
    assert failure.message == "evil.test is not a host this service allows"


def test_a_sign_in_that_is_not_user_and_password_is_refused() -> None:
    failure = refused("mssql://localhost", "no colon")
    assert failure.refusal is Refusal.CREDENTIAL_MISSING
    assert failure.message == "a basic credential is user:password"


def test_a_service_that_is_not_sql_server_or_has_no_user_and_password_is_refused() -> None:
    sales = config("mssql://localhost")
    basic = Auth(id=UUID(int=0), kind="api", config=Basic(allowed_hosts=ALLOWED))
    assert check(CALL, sales, basic) == (sales, Basic(allowed_hosts=ALLOWED))
    for other, auth in [
        (SqliteConfig(version="3", hash="h"), basic),
        (sales, Auth(id=UUID(int=0), kind="api", config=Public(allowed_hosts=ALLOWED))),
    ]:
        with pytest.raises(Refused) as raised:
            check(CALL, other, auth)
        assert raised.value.refusal is Refusal.MALFORMED_CALL
