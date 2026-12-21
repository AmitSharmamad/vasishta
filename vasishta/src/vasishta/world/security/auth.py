"""How one service is proven on one path."""

from datetime import datetime
from typing import Literal, Self
from uuid import UUID

import httpx
from psycopg import AsyncConnection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel, SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.api.key import Key
from vasishta.world.security.api.oauth import OAuth
from vasishta.world.security.api.public import Public
from vasishta.world.security.api.saml import Saml
from vasishta.world.security.api.signed import Signed
from vasishta.world.security.credential import Credential
from vasishta.world.security.encryption import Encryption
from vasishta.world.security.registry import AuthConfig
from vasishta.world.security.webhook.ed25519 import Ed25519
from vasishta.world.security.webhook.hmac import Hmac
from vasishta.world.security.webhook.token import Token

Kind = Literal["api", "webhook", "websocket"]
COLUMNS = "a.id, a.kind, a.config"
LINKED = f"""
    SELECT {COLUMNS} FROM world.auth a
    JOIN world.service_auth l ON l.auth_id = a.id WHERE l.service_id = %s AND l.kind = %s
"""
CALLING = f"""
    SELECT l.service_id, {COLUMNS} FROM world.auth a
    JOIN world.service_auth l ON l.auth_id = a.id WHERE l.service_id = ANY(%s) AND l.kind = 'api'
"""
FORGET = """
    DELETE FROM world.credentials c USING world.auth a
    WHERE c.auth_id = a.id AND a.id = %s AND a.type IS DISTINCT FROM %s
"""
CHANGE = f"UPDATE world.auth a SET config = %s WHERE a.id = %s RETURNING {COLUMNS}"
WRITE = f"INSERT INTO world.auth AS a (kind, config) VALUES (%s, %s) RETURNING {COLUMNS}"
LINK = """
    INSERT INTO world.service_auth (service_id, kind, auth_id) VALUES (%s, %s, %s)
    ON CONFLICT (service_id, kind) DO UPDATE SET auth_id = EXCLUDED.auth_id
"""
#: An auth row no service is proven by any more goes, and its credentials with it.
ORPHANS = """
    DELETE FROM world.auth a
    WHERE NOT EXISTS (SELECT 1 FROM world.service_auth l WHERE l.auth_id = a.id)
"""


class Auth(BaseModel):
    model_config = {"frozen": True}

    id: UUID
    kind: Kind
    config: AuthConfig

    @property
    def type(self) -> str:
        return self.config.type

    def calling(self) -> Public | OAuth | Key | Basic | Saml | Signed | Connection:
        """The scheme that calls an API, for a row on the api path."""
        if not isinstance(self.config, Public | OAuth | Key | Basic | Saml | Signed | Connection):
            raise Refused(Refusal.MALFORMED_CALL, f"{self.type} does not call an API")
        return self.config

    def signing(self) -> Hmac | Ed25519 | Token:
        """The scheme that proves an event, for a row on the webhook path."""
        if not isinstance(self.config, Hmac | Ed25519 | Token):
            raise Refused(Refusal.MALFORMED_CALL, f"{self.type} does not prove an event")
        return self.config

    @classmethod
    async def for_service[Row](
        cls, connection: AsyncConnection[Row], service_id: UUID, kind: Kind
    ) -> Self:
        """How the service is proven on this path; a service with no row for it refuses."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(LINKED, (service_id, kind))
            row = await cursor.fetchone()
        if row is None:
            raise Refused(Refusal.AUTH_MISSING, f"this service has no {kind} auth")
        return cls.model_validate(row)

    async def secret[Row](
        self,
        connection: AsyncConnection[Row],
        http: httpx.AsyncClient,
        encryption: Encryption,
        user_id: UUID | None,
        now: datetime,
    ) -> SecretStr:
        """The user's secret for this path, else the deployment's, renewed when it has expired.

        With none, a scheme that signs in by itself fetches the first and it is kept for the user.
        """
        scheme = self.calling()
        try:
            stored = await Credential.usable(connection, self.id, user_id, scheme.missing())
        except Refused:
            first = await scheme.renew(http, encryption, None)
            if first is None:
                raise
            stored = await Credential.store(connection, encryption, self.id, user_id, first)
        if stored.expired(now):
            fresh = await scheme.renew(http, encryption, stored.refresh_token(encryption))
            if fresh is None:
                message = "the credential has expired; sign in again"
                raise Refused(Refusal.CREDENTIAL_EXPIRED, message)
            stored = await stored.renew(connection, encryption, fresh)
        return stored.reveal(encryption)

    @classmethod
    async def get[Row](cls, connection: AsyncConnection[Row], auth_id: UUID) -> Self:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(f"SELECT {COLUMNS} FROM world.auth a WHERE a.id = %s", (auth_id,))
            return cls.model_validate(await cursor.fetchone())

    @classmethod
    async def write[Row](
        cls, connection: AsyncConnection[Row], service_id: UUID, kind: Kind, config: AuthConfig
    ) -> Self:
        """Change the row the service has on this path, or write and link one.

        Another scheme type drops the credentials of every service on that row.
        """
        stored = Jsonb(config.model_dump(mode="json"))
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(LINKED, (service_id, kind))
            linked = await cursor.fetchone()
            if linked is None:
                await cursor.execute(WRITE, (kind, stored))
            else:
                await cursor.execute(FORGET, (linked["id"], config.type))
                await cursor.execute(CHANGE, (stored, linked["id"]))
            row = await cursor.fetchone()
            assert row is not None
            if linked is None:
                await cursor.execute(LINK, (service_id, kind, row["id"]))
        return cls.model_validate(row)

    @classmethod
    async def share[Row](
        cls, connection: AsyncConnection[Row], service_id: UUID, kind: Kind, other_id: UUID
    ) -> Self:
        """Prove the service as another is on this path: one row, one credential.

        The row it leaves goes when nothing else is proven by it.
        """
        proven = await cls.for_service(connection, other_id, kind)
        await connection.execute(LINK, (service_id, kind, proven.id))
        await connection.execute(ORPHANS)
        return proven

    @classmethod
    async def sweep[Row](cls, connection: AsyncConnection[Row]) -> None:
        """After a service went: the auth rows it alone was proven by go too."""
        await connection.execute(ORPHANS)


class Standing(BaseModel):
    """Where a service stands for one user on its api path, as the schemes themselves say."""

    model_config = {"frozen": True}

    auth: str | None
    registered: bool
    credential: Literal["missing", "held", "expired"]
    expires_at: datetime | None

    @classmethod
    def none(cls) -> Self:
        """A service with no api row: no scheme, nothing registered, nothing held."""
        return cls(auth=None, registered=False, credential="missing", expires_at=None)

    @classmethod
    async def read[Row](
        cls,
        connection: AsyncConnection[Row],
        user_id: UUID | None,
        service_ids: list[UUID],
        now: datetime,
    ) -> dict[UUID, Self]:
        """One standing per service asked for, from the auth rows and credentials alone."""
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(CALLING, (service_ids,))
            rows = await cursor.fetchall()
        auths = {row["service_id"]: Auth.model_validate(row) for row in rows}
        held = await Credential.for_auths(connection, [one.id for one in auths.values()], user_id)
        standing = {service_id: cls.none() for service_id in service_ids}
        for service_id, auth in auths.items():
            scheme = auth.calling()
            stored = held.get(auth.id)
            registered = not isinstance(scheme, OAuth) or scheme.client_id is not None
            credential: Literal["missing", "held", "expired"] = "missing"
            if stored is not None:
                credential = stored.standing(now)
            # A scheme that signs in by itself takes its token on the call: once registered, held.
            if isinstance(scheme, OAuth) and scheme.alone() and registered:
                credential = "held"
            standing[service_id] = cls(
                auth=auth.type,
                registered=registered,
                credential=credential,
                expires_at=None if stored is None else stored.expires_at,
            )
        return standing
