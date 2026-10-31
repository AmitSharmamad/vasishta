"""Install: put a service into the world from a spec the user has, or update one; asks first."""

from uuid import UUID

from langgraph.config import get_stream_writer
from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.services.install import InstallCall, Spec, spec_text
from vasishta.world.services.publish import Installed, describe, publish, summary
from vasishta.world.services.registry import PLUGS

NAME = "install"
DESCRIPTION = (
    "Install services from specs you author in this chat, or update installed ones: a list of "
    "name and file, one tool for all; give every service of a batch in one call. Write the "
    "spec with python under $OUT and give the /files path it comes back as. "
    + " ".join(f"For {tool}, the spec is {plug.takes}." for tool, plug in PLUGS.items())
    + " dry_run checks the specs and writes nothing; a real install asks the user once for "
    "the batch. The reply is a row per service: installed, or refused with the reason."
)


def dry(call: BaseModel) -> bool:
    return isinstance(call, InstallCall) and call.dry_run


def real(call: BaseModel) -> bool:
    return isinstance(call, InstallCall) and not call.dry_run


TRAITS = Traits(reads=dry, sends_out=False, untrusted=False, confirms=real)


class Outcome(BaseModel):
    """One service of the batch as it ended: installed, or refused with the reason."""

    model_config = {"frozen": True}

    name: str
    installed: Installed | None = None
    refusal: Refusal | None = None
    message: str | None = None


async def one[Row](
    host: Host, connection: AsyncConnection[Row], spec: Spec, tool: str, *, dry_run: bool
) -> Installed:
    """A dry run describes and reports; a real install writes everything the spec declares."""
    text = spec_text(host, spec)
    if dry_run:
        described = describe(tool, text)
        return summary(spec.name, described, written=False)
    return await publish(host, connection, spec.name, tool, text)


def told(event: dict[str, object]) -> None:
    """One step of the batch to the chat's stream; nothing when no graph is running."""
    try:
        writer = get_stream_writer()
    except RuntimeError:
        return
    writer(event)


async def install[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: InstallCall
) -> list[Outcome]:
    """Each service in turn, each in its own savepoint, so one bad spec takes only itself down."""
    outcomes = []
    total = len(call.specs)
    for index, spec in enumerate(call.specs, start=1):
        step = {"kind": "installing", "name": spec.name, "index": index, "total": total}
        told({**step, "state": "started"})
        try:
            async with connection.transaction():
                done = await one(host, connection, spec, call.tool, dry_run=call.dry_run)
            outcomes.append(Outcome(name=spec.name, installed=done))
            told({**step, "state": "installed", "documents": done.documents})
        except Refused as refused:
            outcomes.append(
                Outcome(name=spec.name, refusal=refused.refusal, message=refused.message)
            )
            told(
                {**step, "state": "refused", "refusal": refused.refusal, "message": refused.message}
            )
    return outcomes
