"""The final secret for one auth and one user, and a sign-in while it is in progress."""

import base64
from datetime import datetime
from typing import Literal, Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel, SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.encryption import Encryption

COLUMNS = "id, auth_id, user_id, secret, expires_at, config, updated_at"
HELD = """
    SELECT l.service_id, a.config ->> 'type' AS type, c.expires_at FROM world.credentials c
    JOIN world.auth a ON a.id = c.auth_id JOIN world.service_auth l ON l.auth_id = a.id
    WHERE c.user_id IS NOT DISTINCT FROM %s AND l.kind = 'api'
"""
FOR_AUTHS = f"""
    SELECT {COLUMNS} FROM world.credentials
    WHERE auth_id = ANY(%s) AND user_id IS NOT DISTINCT FROM %s
"""
USABLE = f"""
    SELECT {COLUMNS} FROM world.credentials
    WHERE auth_id = %s AND (user_id = %s OR user_id IS NULL)
    ORDER BY user_id NULLS LAST LIMIT 1
"""
WRITE = f"""
    INSERT INTO world.credentials (auth_id, user_id, secret, expires_at, config)
    VALUES (%s, %s, %s, %s, %s)
    ON CONFLICT (auth_id, user_id) DO UPDATE
        SET secret = EXCLUDED.secret, expires_at = EXCLUDED.expires_at,
            config = EXCLUDED.config, updated_at = now()
    RETURNING {COLUMNS}
"""


class SignIn(BaseModel):
    model_config = {"frozen": True}

    state: str
    verifier: str
    expires_at: datetime


class CredentialConfig(BaseModel):
    model_config = {"frozen": True}

    key_id: str
    signin: SignIn | None = None
    #: A refresh token, sealed under the master key, as urlsafe base64.
    refresh: str | None = None


class Secret(BaseModel):
    """A secret as a scheme hands it over: the value, its expiry, and a refresh token, when any."""

    model_config = {"frozen": True}

    value: SecretStr
    expires_at: datetime | None = None
    refresh: SecretStr | None = None


def sealed(encryption: Encryption, secret: Secret) -> CredentialConfig:
    """The config a stored secret gets: the key's id, and its refresh token sealed."""
    if secret.refresh is None:
        return CredentialConfig(key_id=encryption.key_id)
    kept = base64.urlsafe_b64encode(encryption.seal(secret.refresh.get_secret_value())).decode()
    return CredentialConfig(key_id=encryption.key_id, refresh=kept)


async def fetch[Row](
    connection: AsyncConnection[Row], query: str, params: tuple[object, ...]
) -> dict[str, object] | None:
    async with connection.cursor(row_factory=dict_row) as cursor:
        await cursor.execute(query, params)
        return await cursor.fetchone()


class Held(BaseModel):
    """One credential as the user holds it: the service it proves, its scheme, when it expires."""

    model_config = {"frozen": True}

    service_id: UUID
    type: str
    expires_at: datetime | None


class Credential(BaseModel):
    model_config = {"frozen": True}

    id: UUID
    auth_id: UUID
    user_id: UUID | None
    secret: bytes | None
    expires_at: datetime | None
    config: CredentialConfig
    updated_at: datetime

    @classmethod
    async def get[Row](
        cls,
        connection: AsyncConnection[Row],
        auth_id: UUID,
        user_id: UUID | None,
        missing: Refused,
    ) -> Self:
        """The user's row for this auth; none raises what the scheme says is short."""
        query = (
            f"SELECT {COLUMNS} FROM world.credentials"
            " WHERE auth_id = %s AND user_id IS NOT DISTINCT FROM %s"
        )
        row = await fetch(connection, query, (auth_id, user_id))
        if row is None:
            raise missing
        return cls.model_validate(row)

    @classmethod
    async def usable[Row](
        cls,
        connection: AsyncConnection[Row],
        auth_id: UUID,
        user_id: UUID | None,
        missing: Refused,
    ) -> Self:
        """The user's row for this auth, else the deployment's; neither raises what is short."""
        row = await fetch(connection, USABLE, (auth_id, user_id))
        if row is None:
            raise missing
        return cls.model_validate(row)

    @classmethod
    async def store[Row](
        cls,
        connection: AsyncConnection[Row],
        encryption: Encryption,
        auth_id: UUID,
        user_id: UUID | None,
        secret: Secret,
    ) -> Self:
        """Seal the secret and write the row, replacing one already there."""
        config = sealed(encryption, secret)
        values = (
            auth_id,
            user_id,
            encryption.seal(secret.value.get_secret_value()),
            secret.expires_at,
            Jsonb(config.model_dump(mode="json")),
        )
        row = await fetch(connection, WRITE, values)
        return cls.model_validate(row)

    @classmethod
    async def begin_signin[Row](
        cls,
        connection: AsyncConnection[Row],
        encryption: Encryption,
        auth_id: UUID,
        user_id: UUID | None,
        signin: SignIn,
    ) -> Self:
        """A row with no secret yet, holding what the vendor's redirect must match."""
        config = CredentialConfig(key_id=encryption.key_id, signin=signin)
        values = (auth_id, user_id, None, None, Jsonb(config.model_dump(mode="json")))
        row = await fetch(connection, WRITE, values)
        return cls.model_validate(row)

    @classmethod
    async def by_signin[Row](
        cls, connection: AsyncConnection[Row], state: str, now: datetime
    ) -> Self:
        query = f"SELECT {COLUMNS} FROM world.credentials WHERE config -> 'signin' ->> 'state' = %s"
        row = await fetch(connection, query, (state,))
        if row is None:
            raise Refused(Refusal.CREDENTIAL_MISSING, "no sign-in with this state")
        credential = cls.model_validate(row)
        if credential.config.signin is None or credential.config.signin.expires_at <= now:
            raise Refused(Refusal.CREDENTIAL_MISSING, "the sign-in has expired")
        return credential

    async def finish_signin[Row](
        self, connection: AsyncConnection[Row], encryption: Encryption, secret: Secret
    ) -> Self:
        """Seal the token into the row and clear the sign-in."""
        query = f"""
            UPDATE world.credentials
            SET secret = %s, expires_at = %s, config = %s, updated_at = now()
            WHERE id = %s RETURNING {COLUMNS}
        """
        config = sealed(encryption, secret)
        values = (
            encryption.seal(secret.value.get_secret_value()),
            secret.expires_at,
            Jsonb(config.model_dump(mode="json")),
            self.id,
        )
        row = await fetch(connection, query, values)
        return self.model_validate(row)

    def reveal(self, encryption: Encryption) -> SecretStr:
        if self.secret is None:
            raise Refused(Refusal.SIGN_IN_REQUIRED, "the sign-in has not finished")
        if self.config.key_id != encryption.key_id:
            message = "sealed under a master key this deployment no longer holds"
            raise Refused(Refusal.CREDENTIAL_REJECTED, message)
        return encryption.unseal(self.secret)

    async def renew[Row](
        self, connection: AsyncConnection[Row], encryption: Encryption, secret: Secret
    ) -> Self:
        """A fresh token for the expired one; the refresh token stays unless a new one came."""
        kept = (
            secret
            if secret.refresh is not None
            else secret.model_copy(update={"refresh": self.refresh_token(encryption)})
        )
        return await self.finish_signin(connection, encryption, kept)

    def refresh_token(self, encryption: Encryption) -> SecretStr | None:
        if self.config.refresh is None:
            return None
        return encryption.unseal(base64.urlsafe_b64decode(self.config.refresh))

    def expired(self, now: datetime) -> bool:
        return self.expires_at is not None and self.expires_at <= now

    def standing(self, now: datetime) -> Literal["missing", "held", "expired"]:
        """No token yet, usable, or past expiry with nothing to renew it."""
        if self.secret is None:
            return "missing"
        if self.expired(now) and self.config.refresh is None:
            return "expired"
        return "held"

    @classmethod
    async def for_auths[Row](
        cls, connection: AsyncConnection[Row], auth_ids: list[UUID], user_id: UUID | None
    ) -> dict[UUID, Self]:
        """The user's credential on each of these auth rows, by auth id."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(FOR_AUTHS, (auth_ids, user_id))
            rows = await cursor.fetchall()
        found = [cls.model_validate(row) for row in rows]
        return {one.auth_id: one for one in found}

    @classmethod
    async def held[Row](cls, connection: AsyncConnection[Row], user_id: UUID | None) -> list[Held]:
        """The api credentials this user holds, by the service each proves."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(HELD, (user_id,))
            return [Held.model_validate(row) for row in await cursor.fetchall()]

    async def remove[Row](self, connection: AsyncConnection[Row]) -> None:
        await connection.execute("DELETE FROM world.credentials WHERE id = %s", (self.id,))
