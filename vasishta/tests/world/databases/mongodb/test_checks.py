"""The connection string held to its hosts, encrypted off this machine, and never repeated."""

import pytest
from pydantic import SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.mongodb.checks import Address, address

HOSTS = ["127.0.0.1", "localhost", "db.example.test", "c0.abc.example.test"]
SIGN_IN = "reader:s3cret@"


def place(string: str, database: str | None = "shop") -> Address:
    return address(SecretStr(string), HOSTS, database)


def refused(string: str, database: str | None = "shop") -> Refused:
    with pytest.raises(Refused) as raised:
        place(string, database)
    assert "s3cret" not in raised.value.message
    assert "reader" not in raised.value.message
    return raised.value


def test_one_host_is_gone_to_direct_and_several_only_by_their_names() -> None:
    one = place(f"mongodb://{SIGN_IN}DB.example.test:4000/")
    assert (one.direct, one.hosts) == (True, frozenset({"db.example.test"}))
    many = place(f"mongodb://{SIGN_IN}db.example.test,localhost:5/?replicaSet=r")
    assert (many.direct, many.hosts) == (False, frozenset({"db.example.test", "localhost"}))
    assert not place("mongodb://db.example.test/?loadBalanced=true").direct
    by_dns = place(f"mongodb+srv://{SIGN_IN}c0.abc.example.test/")
    assert (by_dns.direct, by_dns.hosts) == (False, None)


def test_off_this_machine_the_wire_is_encrypted_whatever_the_string_says() -> None:
    assert not place("mongodb://localhost/").encrypted
    assert place("mongodb://localhost/?ssl=true").encrypted
    for string in (
        "mongodb://db.example.test/?tls=false",
        "mongodb://db.example.test/?ssl=false",
        "mongodb://localhost,db.example.test/",
        "mongodb+srv://c0.abc.example.test/?tls=false",
    ):
        assert place(string).encrypted


@pytest.mark.parametrize(
    "option", ["tlsInsecure", "tlsAllowInvalidCertificates", "TLSALLOWINVALIDHOSTNAMES"]
)
def test_certificate_checks_are_turned_off_only_to_this_machine(option: str) -> None:
    said = refused(f"mongodb://{SIGN_IN}db.example.test/?{option}=true")
    assert said.refusal is Refusal.CREDENTIAL_REJECTED
    assert "certificate" in said.message
    assert place(f"mongodb://localhost/?tls=true&{option}=true").encrypted


@pytest.mark.parametrize(
    "string",
    [
        f"mongodb://{SIGN_IN}evil.example.test/",
        f"mongodb://{SIGN_IN}localhost,evil.example.test/",
        f"mongodb+srv://{SIGN_IN}evil.example.test/",
        "mongodb://localhost#@evil.example.test/",
    ],
)
def test_a_host_the_service_does_not_allow_is_refused_by_its_name(string: str) -> None:
    said = refused(string)
    assert said.refusal is Refusal.HOST_NOT_ALLOWED
    assert said.message == "evil.example.test is not a host this service allows"


@pytest.mark.parametrize(
    "string",
    [
        "",
        "reader s3cret",
        "mongodb://",
        "mongodb://reader:s3:cret@localhost/",
        "mongodb://reader:s3cret%zz@localhost/",
        f"mongodb://{SIGN_IN}localhost:s3cret/",
        f"mongodb://{SIGN_IN}localhost/?s3cret",
    ],
)
def test_a_string_that_is_not_one_is_refused_without_repeating_it(string: str) -> None:
    assert refused(string).refusal is Refusal.CREDENTIAL_REJECTED


def test_the_database_is_the_calls_own_or_the_one_the_string_names() -> None:
    assert place("mongodb://localhost/books", None).database == "books"
    assert place("mongodb://localhost/books", "admin").database == "admin"
    missing = refused(f"mongodb://{SIGN_IN}localhost/?tls=true", None)
    assert missing.refusal is Refusal.MALFORMED_CALL
