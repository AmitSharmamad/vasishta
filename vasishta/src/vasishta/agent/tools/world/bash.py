"""Bash: list, inspect and reshape the files the agent was given, in the sandbox with no network."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.sandbox.run import SHELL, BashCall, Run, run

NAME = "bash"
DESCRIPTION = (
    "Run sh in the sandbox; its working folder is scratch. Has ls, cat, head, wc, grep, sed, "
    "awk, find, sort, jq, file, unzip, tar. For heavy work or charts, python."
)


def always(call: BaseModel) -> bool:
    return isinstance(call, BashCall)


TRAITS = Traits(reads=always, sends_out=False, untrusted=False, lasts=True)


async def bash[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: BashCall
) -> Run:
    return await run(host.config, call.script, SHELL)
