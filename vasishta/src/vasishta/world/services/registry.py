"""Every tool a service can be reached through, and how each describes a service from its spec."""

from typing import Annotated

from pydantic import Field

from vasishta.world.core.described import Plug
from vasishta.world.databases.postgres.config import PostgresConfig
from vasishta.world.protocols.rest import spec as rest
from vasishta.world.protocols.rest.config import RestConfig

ServiceConfig = Annotated[RestConfig | PostgresConfig, Field(discriminator="tool")]

#: One line per tool that can be installed from a spec.
PLUGS: dict[str, Plug] = {
    "rest": Plug(takes=rest.TAKES, describe=rest.describe)
}
