"""Uninstall: take a service out of the world, with everything that hangs off it; asks first."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.agent.tools.world.install import told
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.packages.install import removed
from vasishta.world.security.auth import Auth
from vasishta.world.services.uninstall import UninstallCall

NAME = "uninstall"
DESCRIPTION = (
    "Uninstall services and packages by name, every one of a batch in one call. Their documents, "
    "auth rows, credentials, webhooks, events, notifications and a package's app go with them. "
    "Asks the user once for the batch. The reply is a row per name: removed, or refused with "
    "the reason."
)


def never(call: BaseModel) -> bool:
    return not isinstance(call, UninstallCall)


def always(call: BaseModel) -> bool:
    return isinstance(call, UninstallCall)


TRAITS = Traits(reads=never, sends_out=False, untrusted=False, confirms=always)


class Outcome(BaseModel):
    """One service of the batch as it ended: removed, or refused with the reason."""

    model_config = {"frozen": True}

    name: str
    removed: bool = False
    refusal: Refusal | None = None
    message: str | None = None


async def uninstall[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: UninstallCall
) -> list[Outcome]:
    """Each service in turn, each in its own savepoint; the auth sweep once at the end."""
    outcomes = []
    total = len(call.names)
    for index, name in enumerate(call.names, start=1):
        step = {"kind": "uninstalling", "name": name, "index": index, "total": total}
        told({**step, "state": "started"})
        try:
            async with connection.transaction():
                await removed(host.config, connection, name)
            outcomes.append(Outcome(name=name, removed=True))
            told({**step, "state": "removed"})
        except Refused as refused:
            outcomes.append(Outcome(name=name, refusal=refused.refusal, message=refused.message))
            told(
                {**step, "state": "refused", "refusal": refused.refusal, "message": refused.message}
            )
    await Auth.sweep(connection)
    return outcomes
