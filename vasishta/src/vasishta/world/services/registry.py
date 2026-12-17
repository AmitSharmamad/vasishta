"""Every tool a service can be reached through, and the config each one keeps."""

from typing import Annotated

from pydantic import Field

from vasishta.world.databases.mongodb.config import MongodbConfig
from vasishta.world.databases.postgres.config import PostgresConfig
from vasishta.world.databases.sqlite.config import SqliteConfig
from vasishta.world.protocols.cli.config import CliConfig
from vasishta.world.protocols.graphql.config import GraphqlConfig
from vasishta.world.protocols.grpc.config import GrpcConfig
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

#: The tools a service can be installed for.
PLUGS = ("rest", "grpc", "graphql", "cli")
