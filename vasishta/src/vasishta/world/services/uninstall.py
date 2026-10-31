"""Uninstalling services: the call, and what the user is asked to approve."""

from psycopg import AsyncConnection
from pydantic import BaseModel, Field

from vasishta.world.services.service import Service


class UninstallCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    names: list[str] = Field(
        min_length=1, description="The services to uninstall; one is a list of one."
    )


class Removed(BaseModel):
    model_config = {"frozen": True}

    name: str


async def review[Row](connection: AsyncConnection[Row], call: UninstallCall) -> str:
    """One line per service; a name that is not installed refuses before anything is asked."""
    lines = []
    for name in call.names:
        service = await Service.get(connection, name)
        lines.append(f"Uninstall service '{service.name}' and everything stored for it")
    return "\n".join(lines)
