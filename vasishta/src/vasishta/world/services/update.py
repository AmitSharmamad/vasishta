"""Updating services: the call, and an installed service's documents replaced from a spec."""

from psycopg import AsyncConnection
from pydantic import BaseModel, Field

from vasishta.host import Host
from vasishta.world.protocols.cli.config import CliConfig
from vasishta.world.protocols.cli.fetch import fetched
from vasishta.world.protocols.grpc.config import GrpcConfig
from vasishta.world.services.document import Document, Embedding
from vasishta.world.services.install import Spec, spec_text
from vasishta.world.services.publish import describe
from vasishta.world.services.registry import PLUGS
from vasishta.world.services.service import Service


class UpdateCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    specs: list[Spec] = Field(
        min_length=1,
        description="The installed services to update, one entry each: its name and its new spec.",
    )
    tool: str = Field(description=f"How the specs are reached: one of {', '.join(PLUGS)}.")
    dry_run: bool = False


class Updated(BaseModel):
    """What an update ended as: how many documents it adds, changes and drops."""

    model_config = {"frozen": True}

    added: int
    changed: int
    dropped: int


async def updated[Row](
    host: Host, connection: AsyncConnection[Row], spec: Spec, call: UpdateCall
) -> Updated:
    """One service's documents replaced by its spec's; its auth and credentials not written.

    A name that is not installed refuses. A dry run counts and writes nothing.
    """
    service = await Service.get(connection, spec.name)
    text = spec_text(host, spec)
    described = describe(call.tool, text)
    documents = described.documents
    held = {one.key: one for one in await Document.for_service(connection, service.id)}
    kept = [(one, held[one.key]) for one in documents if one.key in held]
    counted = Updated(
        added=len(documents) - len(kept),
        changed=sum(
            1
            for one, was in kept
            if (one.searchable, one.content, one.hitl) != (was.searchable, was.content, was.hitl)
        ),
        dropped=len(held) - len(kept),
    )
    if call.dry_run:
        return counted
    if isinstance(service.config, GrpcConfig):
        await service.rewrite(connection, text)  # a gRPC call reads its types from the spec
    if isinstance(described.config, CliConfig):
        await fetched(host, spec.name, described.config)
    await Document.replace(connection, service.id, documents)
    model = host.config.embedder.model
    pending = await Document.unembedded(connection, service.id, model)
    vectors = await host.embed([d.searchable for d in pending])
    await Embedding.write(
        connection,
        [
            Embedding(document_id=d.id, model=model, vector=v)
            for d, v in zip(pending, vectors, strict=True)
        ],
    )
    return counted
