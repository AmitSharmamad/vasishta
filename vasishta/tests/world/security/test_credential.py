"""A credential is stored sealed, read back whole, replaced in place, and signed in through."""

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import psycopg
import pytest
from psycopg.rows import DictRow
from pydantic import SecretStr

from tests.conftest import someone
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.credential import Credential, Secret, SignIn
from vasishta.world.security.encryption import Encryption

NOW = datetime(2026, 10, 12, 12, 0, tzinfo=UTC)


def secret(value: str, expires_at: datetime | None = None) -> Secret:
    return Secret(value=SecretStr(value), expires_at=expires_at)


async def test_store_then_get_reveals_the_secret(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption, auth_id: UUID
) -> None:
    user = await someone(connection)
    stored = await Credential.store(connection, encryption, auth_id, user, secret("ghp_token"))
    found = await Credential.get(
        connection, auth_id, user, Refused(Refusal.CREDENTIAL_MISSING, "none")
    )
    assert found.id == stored.id
    assert found.reveal(encryption).get_secret_value() == "ghp_token"
    assert found.secret != b"ghp_token"


async def test_get_refuses_when_there_is_none(
    connection: psycopg.AsyncConnection[DictRow], auth_id: UUID
) -> None:
    with pytest.raises(Refused) as refused:
        await Credential.get(
            connection, auth_id, uuid4(), Refused(Refusal.CREDENTIAL_MISSING, "none")
        )
    assert refused.value.refusal is Refusal.CREDENTIAL_MISSING


async def test_store_replaces_the_row_for_the_same_auth_and_user(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption, auth_id: UUID
) -> None:
    user = await someone(connection)
    first = await Credential.store(connection, encryption, auth_id, user, secret("old-token"))
    second = await Credential.store(connection, encryption, auth_id, user, secret("fresh-token"))
    assert second.id == first.id
    assert second.reveal(encryption).get_secret_value() == "fresh-token"


async def test_a_deployment_credential_has_no_user(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption, auth_id: UUID
) -> None:
    await Credential.store(connection, encryption, auth_id, None, secret("client-secret"))
    found = await Credential.get(
        connection, auth_id, None, Refused(Refusal.CREDENTIAL_MISSING, "none")
    )
    assert found.user_id is None
    assert found.reveal(encryption).get_secret_value() == "client-secret"


async def test_a_user_with_no_row_uses_the_deployments_and_their_own_row_comes_first(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption, auth_id: UUID
) -> None:
    user = await someone(connection)
    none = Refused(Refusal.CREDENTIAL_MISSING, "none")
    with pytest.raises(Refused):
        await Credential.usable(connection, auth_id, user, none)
    await Credential.store(connection, encryption, auth_id, None, secret("everyones"))
    everyones = await Credential.usable(connection, auth_id, user, none)
    assert everyones.reveal(encryption).get_secret_value() == "everyones"
    await Credential.store(connection, encryption, auth_id, user, secret("mine"))
    own = await Credential.usable(connection, auth_id, user, none)
    assert own.reveal(encryption).get_secret_value() == "mine"


async def test_expiry(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption, auth_id: UUID
) -> None:
    soon = NOW + timedelta(minutes=5)
    stored = await Credential.store(
        connection, encryption, auth_id, await someone(connection), secret("t", soon)
    )
    assert not stored.expired(NOW)
    assert stored.expired(soon)


async def test_signin_from_begin_to_reveal(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption, auth_id: UUID
) -> None:
    user = await someone(connection)
    signin = SignIn(state="s3cr3t-state", verifier="v", expires_at=NOW + timedelta(minutes=10))
    pending = await Credential.begin_signin(connection, encryption, auth_id, user, signin)
    assert pending.standing(NOW) == "missing"
    with pytest.raises(Refused) as refused:
        pending.reveal(encryption)
    assert refused.value.refusal is Refusal.SIGN_IN_REQUIRED
    found = await Credential.by_signin(connection, "s3cr3t-state", NOW)
    assert found.id == pending.id
    done = await found.finish_signin(
        connection, encryption, secret("access-token", NOW + timedelta(hours=1))
    )
    assert done.config.signin is None
    assert done.reveal(encryption).get_secret_value() == "access-token"


async def test_an_unknown_or_expired_signin_is_refused(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption, auth_id: UUID
) -> None:
    with pytest.raises(Refused):
        await Credential.by_signin(connection, "nobody", NOW)
    signin = SignIn(state="late", verifier="v", expires_at=NOW)
    await Credential.begin_signin(
        connection, encryption, auth_id, await someone(connection), signin
    )
    with pytest.raises(Refused):
        await Credential.by_signin(connection, "late", NOW)


async def test_a_row_sealed_under_another_key_is_refused(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption, auth_id: UUID
) -> None:
    stored = await Credential.store(
        connection, encryption, auth_id, await someone(connection), secret("t")
    )
    other = Encryption(key=bytes(32), key_id="0000000000000000")
    with pytest.raises(Refused) as refused:
        stored.reveal(other)
    assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED


async def test_remove(
    connection: psycopg.AsyncConnection[DictRow], encryption: Encryption, auth_id: UUID
) -> None:
    user = await someone(connection)
    stored = await Credential.store(connection, encryption, auth_id, user, secret("t"))
    await stored.remove(connection)
    with pytest.raises(Refused):
        await Credential.get(connection, auth_id, user, Refused(Refusal.CREDENTIAL_MISSING, "none"))
