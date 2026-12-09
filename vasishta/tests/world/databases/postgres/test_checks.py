"""A connection string goes only where its service allows, encrypted off this machine."""

import pytest
from psycopg.pq import Conninfo
from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.postgres.checks import STRICTER, address

ALLOWED = ["localhost", "db.example.test", "other.example.test", "10.0.0.7"]


def test_both_forms_of_a_string_are_read_the_same() -> None:
    url = SecretStr("postgresql://u:p%40@db.example.test:6000/d")
    pairs = SecretStr("host=db.example.test port=6000 user=u password=p@ dbname=d")
    assert address(url, ALLOWED) == address(pairs, ALLOWED)
    given = address(url, ALLOWED)
    assert (given["user"], given["password"], given["port"]) == ("u", "p@", "6000")


def test_off_this_machine_the_wire_is_encrypted_whatever_the_string_says() -> None:
    modes = [
        ("host=localhost", "prefer"),
        ("host=localhost sslmode=disable", "disable"),
        ("host=db.example.test", "require"),
        ("host=db.example.test sslmode=disable", "require"),
        ("host=db.example.test sslmode=allow", "require"),
        ("host=localhost,db.example.test sslmode=prefer", "require"),
        ("host=localhost hostaddr=10.0.0.7", "require"),
        ("host=db.example.test sslmode=verify-ca", "verify-ca"),
        ("host=db.example.test sslmode=verify-full", "verify-full"),
    ]
    for text, mode in modes:
        assert address(SecretStr(text), ALLOWED)["sslmode"] == mode, text


def test_every_host_and_address_must_be_allowed() -> None:
    wrong = [
        "postgresql://hunter:secret@evil.test/d",
        "postgresql://hunter:secret@db.example.test,evil.test/d",
        "host=db.example.test hostaddr=evil.test user=hunter password=secret",
        "host=evil.test hostaddr=10.0.0.7 user=hunter password=secret",
    ]
    for text in wrong:
        with pytest.raises(Refused) as refused:
            address(SecretStr(text), ALLOWED)
        assert refused.value.refusal is Refusal.HOST_NOT_ALLOWED
        assert refused.value.message == "evil.test is not a host this service allows"


def test_a_string_that_cannot_be_used_refuses_without_repeating_it() -> None:
    wrong = [
        ("hunter secret", "not one Postgres can read"),
        ("postgresql://hunter:secret@localhost:5432/d?hunter=secret", "not one Postgres can read"),
        ("", "must name its host"),
        ("postgresql:///hunter", "must name its host"),
        ("host=localhost, user=hunter", "must name its host"),
        ("host=localhost service=hunter", "a file of this server: service"),
        ("host=localhost passfile=/hunter", "a file of this server: passfile"),
        ("host=localhost sslkeylogfile=/hunter", "a file of this server: sslkeylogfile"),
    ]
    for text, said in wrong:
        with pytest.raises(Refused) as refused:
            address(SecretStr(text), ALLOWED)
        assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED
        assert said in refused.value.message
        assert "hunter" not in refused.value.message
        assert refused.value.__cause__ is None


def test_nothing_the_string_leaves_out_is_taken_from_this_servers_environment() -> None:
    given = address(SecretStr("host=localhost"), ALLOWED)
    read = {one.keyword.decode() for one in Conninfo.get_defaults() if one.envvar}
    assert read - set(given) == {"service", *STRICTER}
    assert (given["user"], given["password"], given["hostaddr"]) == ("", "", "")
