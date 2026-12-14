"""Update: an installed service's documents replaced from a new spec; asks first."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.services.update import UpdateCall, Updated, updated

NAME = "update"
DESCRIPTION = (
    "Replace installed services' documents from new specs, each written to "
    "/protocols/<tool>/schema.json. Their sign-in, hosts and credentials stay, whatever the spec "
    "says."
)


def dry(call: BaseModel) -> bool:
    return isinstance(call, UpdateCall) and call.dry_run


def real(call: BaseModel) -> bool:
    return isinstance(call, UpdateCall) and not call.dry_run


TRAITS = Traits(reads=dry, sends_out=False, untrusted=False, confirms=real, reaches=real)


class Outcome(BaseModel):
    """One service of the batch as it ended: updated, or refused with the reason."""

    model_config = {"frozen": True}

    name: str
    updated: Updated | None = None
    refusal: Refusal | None = None
    message: str | None = None


async def update[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: UpdateCall
) -> list[Outcome]:
    """Each spec in turn, each in its own savepoint, so one bad file takes only itself down."""
    outcomes = []
    for spec in call.specs:
        try:
            async with connection.transaction():
                done = await updated(host, connection, spec, call)
            outcomes.append(Outcome(name=spec.name, updated=done))
        except Refused as refused:
            outcomes.append(
                Outcome(name=spec.name, refusal=refused.refusal, message=refused.message)
            )
    return outcomes
