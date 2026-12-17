"""Write a described service into the world: the row, its auth, its documents, their vectors."""

from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.host import Host
from vasishta.world.core.described import Described
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.packages.manifest import ServiceFile, ServiceHalf, parsed
from vasishta.world.protocols.cli.config import CliConfig
from vasishta.world.protocols.cli.fetch import fetched
from vasishta.world.protocols.grpc import spec as grpc
from vasishta.world.security.auth import Auth
from vasishta.world.security.known import known
from vasishta.world.services.document import Document, Embedding
from vasishta.world.services.registry import PLUGS
from vasishta.world.services.service import Service


class Installed(BaseModel):
    """What an install ended as: a service's auth and documents, and a package's version and app."""

    model_config = {"frozen": True}

    name: str
    auth: str
    documents: int
    written: bool
    version: str | None = None
    app: bool = False


def describe(tool: str, text: str) -> Described:
    """The service file as written; gRPC alone has a spec of its own, which its calls read."""
    if tool not in PLUGS:
        raise Refused(Refusal.MALFORMED_CALL, f"{tool} is not installed from a spec")
    if tool == "grpc":
        return grpc.describe(text)
    file = parsed(ServiceFile, text.encode(), "the service file")
    return ServiceHalf(file, text).described()


def summary(name: str, described: Described, *, written: bool) -> Installed:
    return Installed(
        name=name, auth=described.auth.type, documents=len(described.documents), written=written
    )


async def publish[Row](
    host: Host, connection: AsyncConnection[Row], name: str, tool: str, text: str
) -> Installed:
    """A spec through its plug, then written as any described service is."""
    return await published(host, connection, name, describe(tool, text), text)


async def published[Row](
    host: Host, connection: AsyncConnection[Row], name: str, described: Described, text: str
) -> Installed:
    """A CLI's program first, then the row, its auth, its documents, and their vectors."""
    if isinstance(described.config, CliConfig):
        await fetched(host, name, described.config)
    service = await Service.install(connection, name, described.config, text)
    await Auth.write(connection, service.id, "api", described.auth)
    for kind, row in known(name).items():
        if kind != "api":
            await Auth.write(connection, service.id, kind, row)
    await indexed(host, connection, service.id, described)
    return summary(name, described, written=True)


async def indexed[Row](
    host: Host, connection: AsyncConnection[Row], service_id: UUID, described: Described
) -> None:
    """The service's documents replaced by these, and the new and changed ones embedded."""
    await Document.replace(connection, service_id, described.documents)
    model = host.config.embedder.model
    pending = await Document.unembedded(connection, service_id, model)
    vectors = await host.embed([d.searchable for d in pending])
    await Embedding.write(
        connection,
        [
            Embedding(document_id=d.id, model=model, vector=v)
            for d, v in zip(pending, vectors, strict=True)
        ],
    )
