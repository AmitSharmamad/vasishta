"""The credential step: the stored secret becomes what the request carries, and nothing else."""

from datetime import UTC, datetime
from uuid import UUID

import httpx
from psycopg import AsyncConnection
from pydantic import BaseModel, Field

from vasishta.host import Host
from vasishta.world.security.api.calling import Attachment, Request
from vasishta.world.security.api.public import Public
from vasishta.world.security.auth import Auth


class Attached(BaseModel):
    """What to add to the request, and every value that must never appear in what comes back."""

    model_config = {"frozen": True}

    attachment: Attachment = Attachment()
    secrets: list[str] = Field(default_factory=list)


async def credential[Row](
    host: Host,
    connection: AsyncConnection[Row],
    auth: Auth,
    user_id: UUID | None,
    request: httpx.Request,
) -> Attached:
    """The request as the scheme sees it, and what the scheme adds to it."""
    scheme = auth.calling()
    if isinstance(scheme, Public):
        return Attached()
    now = datetime.fromtimestamp(host.now(), UTC)
    secret = await auth.secret(connection, host.http, host.encryption, user_id, now)
    seen = Request(
        method=request.method,
        url=str(request.url),
        headers=dict(request.headers),
        body=await request.aread(),
    )
    attachment = scheme.attach(secret, seen, now)
    values = [*attachment.headers.values(), *attachment.query.values()]
    return Attached(attachment=attachment, secrets=[secret.get_secret_value(), *values])
