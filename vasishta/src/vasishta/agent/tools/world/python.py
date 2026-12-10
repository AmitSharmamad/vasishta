"""Python: run the agent's code over the files it was given, in the sandbox with no network."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.agent.tools.traits import Traits
from vasishta.host import Host
from vasishta.world.sandbox.run import PYTHON, PythonCall, Run, run

NAME = "python"
DESCRIPTION = (
    "Run Python in the sandbox; its working folder is scratch. Installed: pandas, numpy, "
    "openpyxl, python-docx, python-pptx, pypdf, matplotlib, pillow."
)


def always(call: BaseModel) -> bool:
    return isinstance(call, PythonCall)


TRAITS = Traits(reads=always, sends_out=False, untrusted=False, lasts=True)


async def python[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: PythonCall
) -> Run:
    return await run(host.config, call.code, PYTHON)
