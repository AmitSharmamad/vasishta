"""Every tool a service can be reached through, and how each describes a service from its spec."""

from typing import Annotated

from pydantic import Field

from vasishta.world.core.described import Plug
from vasishta.world.databases.mongodb.config import MongodbConfig
from vasishta.world.databases.postgres.config import PostgresConfig
from vasishta.world.databases.sqlite.config import SqliteConfig
from vasishta.world.protocols.cli import spec as cli
from vasishta.world.protocols.cli.config import CliConfig
from vasishta.world.protocols.graphql import spec as graphql
from vasishta.world.protocols.graphql.config import GraphqlConfig
from vasishta.world.protocols.grpc import spec as grpc
from vasishta.world.protocols.grpc.config import GrpcConfig
from vasishta.world.protocols.rest import spec as rest
from vasishta.world.protocols.rest.config import RestConfig

ServiceConfig = Annotated[
    RestConfig
    | GrpcConfig
    | GraphqlConfig
    | PostgresConfig
    | SqliteConfig
    | MongodbConfig
    | CliConfig,
    Field(discriminator="tool"),
]

#: One line per tool that can be installed from a spec.
PLUGS: dict[str, Plug] = {
    "rest": Plug(takes=rest.TAKES, describe=rest.describe),
    "grpc": Plug(takes=grpc.TAKES, describe=grpc.describe),
    "graphql": Plug(takes=graphql.TAKES, describe=graphql.describe),
    "cli": Plug(takes=cli.TAKES, describe=cli.describe),
}
