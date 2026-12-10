"""How a CLI describes itself: what the host fetches into the tools folder, and its commands."""

import hashlib
import json
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, ValidationError

from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.cli.config import CliConfig
from vasishta.world.security.api.public import Public

TAKES = (
    "a JSON object of version, commands, and one of pip or binary: commands a list of name and "
    "usage, each usage a plain line of how to run it with bash; pip a list of Python packages, "
    "run as 'python -m <module>'; binary the url of a Linux aarch64 program or of a .tar.gz or "
    ".zip that holds one, its sha256, the command it runs as, and member, its path inside the "
    "archive; the program is fetched once and runs in the sandbox with no network"
)
#: Where uv fetches Python packages from.
PYPI = ["pypi.org", "files.pythonhosted.org"]


class Command(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    name: str = Field(min_length=1)
    usage: str = Field(min_length=1)


class CliSpec(CliConfig):
    """The config's fields and their checks, the commands beside them, and no hash yet."""

    hash: str = ""
    commands: list[Command] = Field(min_length=1)


def read(text: str) -> CliSpec:
    try:
        return CliSpec.model_validate_json(text)
    except ValidationError as error:
        faults = "; ".join(
            f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
            for one in error.errors()
        )
        raise Refused(Refusal.PAYLOAD_INVALID, f"the CLI spec: {faults}") from error


def document(command: Command) -> Document:
    """One command: found by its name and usage, run with bash, never asked since it is offline."""
    content = {"usage": command.usage, "api": {"tool": "bash", "command": command.name}}
    return Document(
        key=command.name,
        searchable=f"{command.name}: {command.usage}",
        content=json.dumps(content),
        hitl=False,
    )


def describe(text: str) -> Described:
    """The plug services take: the config, the hosts it is fetched from, a document a command."""
    spec = read(text)
    hosts = PYPI if spec.binary is None else [urlsplit(str(spec.binary.url)).hostname or ""]
    digest = hashlib.sha256(text.encode()).hexdigest()
    return Described(
        config=CliConfig(version=spec.version, hash=digest, pip=spec.pip, binary=spec.binary),
        auth=Public(allowed_hosts=hosts),
        documents=[document(one) for one in spec.commands],
    )
