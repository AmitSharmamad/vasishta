"""Install: services from specs, and .agent packages, into the world, or updated; asks first."""

from pathlib import Path
from uuid import UUID

from langgraph.config import get_stream_writer
from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.packages import install as packages
from vasishta.world.packages.manifest import Package
from vasishta.world.services.install import InstallCall, Spec, package_of, spec_text
from vasishta.world.services.publish import Installed, describe, publish, summary
from vasishta.world.services.registry import PLUGS

NAME = "install"
DESCRIPTION = (
    "Install services from specs you author in this chat, or update installed ones: a list of "
    "name and file, one tool for all; give every service of a batch in one call. Write the "
    "spec with python under $OUT and give the /files path it comes back as. "
    + " ".join(f"For {tool}, the spec is {plug.takes}." for tool, plug in PLUGS.items())
    + " Or install .agent packages by their /files paths: each a zip whose manifest.json names "
    "it (name, version, description) and holds a service (a service/ file of config, auth and "
    "documents), an app (entry under app/, opens, default_for), or both. "
    "dry_run checks everything and writes nothing; a real install asks the user once for "
    "the batch. The reply is a row per install: installed, or refused with the reason."
)


def dry(call: BaseModel) -> bool:
    return isinstance(call, InstallCall) and call.dry_run


def real(call: BaseModel) -> bool:
    return isinstance(call, InstallCall) and not call.dry_run


TRAITS = Traits(reads=dry, sends_out=False, untrusted=False, confirms=real)


class Outcome(BaseModel):
    """One install of the batch as it ended: installed, or refused with the reason."""

    model_config = {"frozen": True}

    name: str
    installed: Installed | None = None
    refusal: Refusal | None = None
    message: str | None = None


async def one[Row](
    host: Host, connection: AsyncConnection[Row], opened: Spec | Package, call: InstallCall
) -> Installed:
    """A dry run describes and reports; a real install writes everything the file declares."""
    if isinstance(opened, Package):
        return (
            packages.summary(opened, written=False)
            if call.dry_run
            else await packages.installed(host, connection, opened)
        )
    text = spec_text(host, opened)
    if call.dry_run:
        return summary(opened.name, describe(str(call.tool), text), written=False)
    return await publish(host, connection, opened.name, str(call.tool), text)


def told(event: dict[str, object]) -> None:
    """One step of the batch to the chat's stream; nothing when no graph is running."""
    try:
        writer = get_stream_writer()
    except RuntimeError:
        return
    writer(event)


async def step[Row](
    host: Host,
    connection: AsyncConnection[Row],
    call: InstallCall,
    job: Spec | str,
    place: tuple[int, int],
) -> Outcome:
    """One of the batch in its own savepoint, told to the stream as it starts and as it ends."""
    name = job.name if isinstance(job, Spec) else Path(job).name
    told_as: dict[str, object] = {"kind": "installing", "index": place[0], "total": place[1]}
    try:
        opened = job if isinstance(job, Spec) else package_of(host, job)
        name = opened.name
        told({**told_as, "name": name, "state": "started"})
        async with connection.transaction():
            done = await one(host, connection, opened, call)
    except Refused as refused:
        ended = {"state": "refused", "refusal": refused.refusal, "message": refused.message}
        told({**told_as, "name": name, **ended})
        return Outcome(name=name, refusal=refused.refusal, message=refused.message)
    told({**told_as, "name": name, "state": "installed", "documents": done.documents})
    return Outcome(name=name, installed=done)


async def install[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: InstallCall
) -> list[Outcome]:
    """Each spec, then each package, in turn, so one bad file takes only itself down."""
    jobs: list[Spec | str] = [*call.specs, *call.packages]
    return [
        await step(host, connection, call, job, (index, len(jobs)))
        for index, job in enumerate(jobs, start=1)
    ]
