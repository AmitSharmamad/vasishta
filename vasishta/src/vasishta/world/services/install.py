"""Installing: the call, the specs and packages it reads, and what the user is asked to approve."""

from typing import Self

from pydantic import BaseModel, Field, field_validator, model_validator

from vasishta.host import Host
from vasishta.world.core.described import Described
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.packages.manifest import Package, opened
from vasishta.world.sandbox.files import read
from vasishta.world.security.api.calling import Calling
from vasishta.world.services.publish import describe
from vasishta.world.services.registry import PLUGS
from vasishta.world.services.service import plain


class Spec(BaseModel):
    """One service of a batch: its name, and the path of its spec as a tool result gave it."""

    model_config = {"frozen": True, "extra": "forbid"}

    name: str = Field(description="The service's name: lowercase letters, digits, - or _.")
    file: str = Field(description="The path of the spec, as a tool result gave it.")

    @field_validator("name")
    @classmethod
    def named(cls, name: str) -> str:
        return plain(name)


class InstallCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    specs: list[Spec] = Field(
        default_factory=list, description="Services from specs, one entry each, reached by tool."
    )
    packages: list[str] = Field(
        default_factory=list,
        description="The /files paths of .agent packages; each names itself in its manifest.",
    )
    tool: str | None = Field(
        default=None, description=f"How the specs are reached: one of {', '.join(PLUGS)}."
    )
    dry_run: bool = False

    @model_validator(mode="after")
    def whole(self) -> Self:
        """Specs need a plugged tool; a package carries its own; one of the two lists is given."""
        if not self.specs and not self.packages:
            message = "give specs, packages, or both"
            raise ValueError(message)
        if self.specs and self.tool is None:
            message = "specs are reached by tool; give it"
            raise ValueError(message)
        if self.tool is not None and self.tool not in PLUGS:
            message = f"tool is one of {', '.join(PLUGS)}"
            raise ValueError(message)
        return self


def spec_text(host: Host, spec: Spec) -> str:
    raw = read(host.config, spec.file)
    if len(raw) > host.config.spec_bytes:
        raise Refused(Refusal.TOO_LARGE, f"{spec.file} is over the spec size limit")
    try:
        return raw.decode()
    except UnicodeDecodeError as error:
        raise Refused(Refusal.PAYLOAD_INVALID, f"{spec.file} is not utf-8 text") from error


def package_of(host: Host, path: str) -> Package:
    """A .agent file by its /files path, read whole; one over the size limit refuses unread."""
    raw = read(host.config, path)
    if len(raw) > host.config.package_bytes:
        raise Refused(Refusal.TOO_LARGE, f"{path} is over the package size limit")
    return opened(raw, host.config.package_bytes)


def reached(name: str, described: Described) -> list[str]:
    """The lines a service's auth adds to the review; one with no way to be called refuses."""
    if not isinstance(described.auth, Calling):
        raise Refused(Refusal.PAYLOAD_INVALID, f"{name} has no way to be called")
    return [
        f"Reaches {', '.join(described.auth.allowed_hosts)} and no other host",
        f"Signs in with {described.auth.type}",
        f"{len(described.documents)} documents",
    ]


def package_block(package: Package) -> str:
    """What a package asks the user to approve: each half it has, in words."""
    manifest = package.manifest
    lines = [f"Install package '{manifest.name}' {manifest.version}"]
    if package.service is not None:
        lines += reached(manifest.name, package.service.described())
    if manifest.app is not None:
        types = ", ".join(manifest.app.opens)
        lines.append(f"An app that opens {types}, run in its own sandboxed window")
    return "\n".join(lines)


def review(host: Host, call: InstallCall) -> str:
    """What the user is asked to approve, in words, from the files alone; one block per install."""
    blocks = [
        "\n".join(
            [
                f"Install service '{spec.name}'",
                *reached(spec.name, describe(str(call.tool), spec_text(host, spec))),
            ]
        )
        for spec in call.specs
    ]
    blocks += [package_block(package_of(host, path)) for path in call.packages]
    return "\n\n".join(blocks)
