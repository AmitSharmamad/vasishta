"""The credential step: the stored secret becomes the metadata the call carries."""

from datetime import UTC, datetime
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel, Field

from vasishta.host import Host
from vasishta.world.protocols.grpc.checks import Prepared
from vasishta.world.security.api.calling import Request
from vasishta.world.security.api.public import Public
from vasishta.world.security.auth import Auth


class Attached(BaseModel):
    """The metadata to add to the call, and every value that must never appear in the reply."""

    model_config = {"frozen": True}

    headers: dict[str, str] = Field(default_factory=dict)
    secrets: list[str] = Field(default_factory=list)


async def credential[Row](
    host: Host,
    connection: AsyncConnection[Row],
    auth: Auth,
    user_id: UUID | None,
    prepared: Prepared,
) -> Attached:
    """What the service's scheme adds to the call; gRPC takes a name only in lowercase."""
    scheme = auth.calling()
    if isinstance(scheme, Public):
        return Attached()
    now = datetime.fromtimestamp(host.now(), UTC)
    secret = await auth.secret(connection, host.http, host.encryption, user_id, now)
    added = scheme.attach(secret, Request(method="POST", url=prepared.url), now).headers
    return Attached(
        headers={name.lower(): value for name, value in added.items()},
        secrets=[secret.get_secret_value(), *added.values()],
    )
