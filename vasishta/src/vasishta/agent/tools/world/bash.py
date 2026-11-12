"""Bash: list, inspect and reshape the files the agent was given, in the sandbox with no network."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.sandbox.run import SHELL, BashCall, Run, run

NAME = "bash"
DESCRIPTION = (
    "Run a shell script over the files you were given, by their paths, in a sandbox with no "
    "network: ls, cat, head, wc, grep, sed, awk, find, sort, jq, file, unzip and tar. Print "
    "what you need to know; anything written under $OUT comes back as a file. The working "
    "folder is scratch for this run. Folders of the user's machine the user has mounted appear "
    "read-only under /host<their path>; ls /host to see which. Not for calling services, heavy "
    "work or charts; use python."
)


def always(call: BaseModel) -> bool:
    return isinstance(call, BashCall)


TRAITS = Traits(reads=always, sends_out=False, untrusted=False, lasts=True)


async def bash[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: BashCall
) -> Run:
    return await run(host.config, call.script, SHELL)
