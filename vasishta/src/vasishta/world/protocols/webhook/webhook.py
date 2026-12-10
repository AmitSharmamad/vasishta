"""One webhook the user set up: what it listens for, how it was made, what an event does."""

import hashlib
from datetime import datetime
from typing import Literal, Self
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, SecretStr

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.ingress.outcome import Outcome
from vasishta.world.security.encryption import Encryption

State = Literal["pending_handshake", "live", "stopped", "rejected"]
#: The states in which a vendor's request is taken.
RECEIVING = ("pending_handshake", "live")
COLUMNS = "id, service_id, user_id, label, token_hash, secret, state, config, created_at"
WRITE = f"""
    INSERT INTO world.webhooks
        (id, service_id, user_id, label, token_hash, secret, state, config, created_at)
    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
    RETURNING {COLUMNS}
"""


class Registration(BaseModel):
    """The vendor's create call, as the agent composed it from the documentation."""

    model_config = {"frozen": True}

    method: Literal["POST", "PUT", "PATCH"]
    endpoint: str
    path_params: dict[str, str] = Field(default_factory=dict)
    query_params: dict[str, str] = Field(default_factory=dict)
    body: dict[str, object] = Field(default_factory=dict)
    headers: dict[str, str] = Field(default_factory=dict)


class WebhookConfig(BaseModel):
    model_config = {"frozen": True}

    outcome: Outcome
    registration: Registration | None = None
    #: The chat the webhook was set up in, where an agent outcome reports; none outside a chat.
    chat: str | None = None
    vendor_id: str | None = None
    key_id: str | None = None


def hashed(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Webhook(BaseModel):
    model_config = {"frozen": True}

    id: UUID
    service_id: UUID
    user_id: UUID
    label: str
    token_hash: str
    secret: bytes | None
    state: State
    config: WebhookConfig
    created_at: datetime

    async def write[Row](self, connection: AsyncConnection[Row]) -> Self:
        values = (
            self.id,
            self.service_id,
            self.user_id,
            self.label,
            self.token_hash,
            self.secret,
            self.state,
            Jsonb(self.config.model_dump(mode="json")),
            self.created_at,
        )
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(WRITE, values)
            return self.model_validate(await cursor.fetchone())

    @classmethod
    async def get[Row](cls, connection: AsyncConnection[Row], webhook_id: UUID) -> Self:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(
                f"SELECT {COLUMNS} FROM world.webhooks WHERE id = %s", (webhook_id,)
            )
            return cls.model_validate(await cursor.fetchone())

    @classmethod
    async def by_token[Row](cls, connection: AsyncConnection[Row], token: str) -> Self:
        """The webhook a vendor's request is for; none, or one that stopped, refuses."""
        query = f"SELECT {COLUMNS} FROM world.webhooks WHERE token_hash = %s AND state = ANY(%s)"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (hashed(token), list(RECEIVING)))
            row = await cursor.fetchone()
        if row is None:
            raise Refused(Refusal.UNKNOWN_SERVICE, "no webhook receives at this address")
        return cls.model_validate(row)

    @classmethod
    async def installed[Row](cls, connection: AsyncConnection[Row], user_id: UUID) -> list[Self]:
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(
                f"SELECT {COLUMNS} FROM world.webhooks WHERE user_id = %s ORDER BY label",
                (user_id,),
            )
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def mine[Row](
        cls, connection: AsyncConnection[Row], user_id: UUID, webhook_id: UUID
    ) -> Self:
        """The user's webhook by id; an id that is not theirs, or nobody's, refuses."""
        query = f"SELECT {COLUMNS} FROM world.webhooks WHERE id = %s AND user_id = %s"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (webhook_id, user_id))
            row = await cursor.fetchone()
        if row is None:
            raise Refused(Refusal.MALFORMED_CALL, "you have no webhook with this id")
        return cls.model_validate(row)

    @classmethod
    async def by_label[Row](
        cls, connection: AsyncConnection[Row], user_id: UUID, label: str
    ) -> Self:
        query = f"SELECT {COLUMNS} FROM world.webhooks WHERE user_id = %s AND label = %s"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (user_id, label))
            row = await cursor.fetchone()
        if row is None:
            raise Refused(Refusal.MALFORMED_CALL, f"you have no webhook called {label}")
        return cls.model_validate(row)

    async def stop[Row](self, connection: AsyncConnection[Row]) -> Self:
        """No more requests are taken; the vendor's hook stays until an unregister call exists."""
        query = f"UPDATE world.webhooks SET state = 'stopped' WHERE id = %s RETURNING {COLUMNS}"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (self.id,))
            return self.model_validate(await cursor.fetchone())

    async def live[Row](self, connection: AsyncConnection[Row]) -> Self:
        """The vendor has proved the address."""
        query = f"UPDATE world.webhooks SET state = 'live' WHERE id = %s RETURNING {COLUMNS}"
        async with connection.cursor(row_factory=dict_row) as cursor:
            await cursor.execute(query, (self.id,))
            return self.model_validate(await cursor.fetchone())

    def reveal(self, encryption: Encryption) -> SecretStr:
        if self.secret is None:
            raise Refused(Refusal.CREDENTIAL_MISSING, "this webhook has no signing secret yet")
        if self.config.key_id != encryption.key_id:
            message = "sealed under a master key this deployment no longer holds"
            raise Refused(Refusal.CREDENTIAL_REJECTED, message)
        return encryption.unseal(self.secret)
