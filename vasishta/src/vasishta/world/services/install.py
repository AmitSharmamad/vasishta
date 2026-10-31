"""Installing a service: the call, the spec it reads, and what the user is asked to approve."""

from pydantic import BaseModel, Field, field_validator

from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.sandbox.files import read
from vasishta.world.security.api.calling import Calling
from vasishta.world.services.publish import describe
from vasishta.world.services.registry import PLUGS


class Spec(BaseModel):
    """One service of a batch: its name, and the path of its spec as a tool result gave it."""

    model_config = {"frozen": True, "extra": "forbid"}

    name: str = Field(description="The service's name: lowercase letters, digits, - or _.")
    file: str = Field(description="The path of the spec, as a tool result gave it.")

    @field_validator("name")
    @classmethod
    def plain(cls, name: str) -> str:
        allowed = set("abcdefghijklmnopqrstuvwxyz0123456789-_")
        if not name or not name[0].isalpha() or set(name) - allowed:
            message = "a name is lowercase letters, digits, - or _, starting with a letter"
            raise ValueError(message)
        return name


class InstallCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    specs: list[Spec] = Field(
        min_length=1, description="The services to install, one entry each; one is a list of one."
    )
    tool: str = Field(description=f"How they are reached: one of {', '.join(PLUGS)}.")
    dry_run: bool = False

    @field_validator("tool")
    @classmethod
    def plugged(cls, tool: str) -> str:
        """Only a tool with a plug can be installed from a spec; the registry is the list."""
        if tool not in PLUGS:
            message = f"tool is one of {', '.join(PLUGS)}"
            raise ValueError(message)
        return tool


def spec_text(host: Host, spec: Spec) -> str:
    raw = read(host.config, spec.file)
    if len(raw) > host.config.spec_bytes:
        raise Refused(Refusal.TOO_LARGE, f"{spec.file} is over the spec size limit")
    try:
        return raw.decode()
    except UnicodeDecodeError as error:
        raise Refused(Refusal.PAYLOAD_INVALID, f"{spec.file} is not utf-8 text") from error


def review(host: Host, call: InstallCall) -> str:
    """What the user is asked to approve, in words, from the specs alone; one block per service."""
    blocks = []
    for spec in call.specs:
        described = describe(call.tool, spec_text(host, spec))
        if not isinstance(described.auth, Calling):
            raise Refused(Refusal.PAYLOAD_INVALID, f"{spec.name} has no way to be called")
        blocks.append(
            "\n".join(
                [
                    f"Install service '{spec.name}'",
                    f"Reaches {', '.join(described.auth.allowed_hosts)} and no other host",
                    f"Signs in with {described.auth.type}",
                    f"{len(described.pieces)} documents",
                ]
            )
        )
    return "\n\n".join(blocks)
