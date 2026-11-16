"""The mock services installed as any service is, the run's credential stored, the engine pinned."""

import json
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import SecretStr

from harness.config import ENGINE, SERVICES, SPECS
from vasishta.host import Host
from vasishta.world.core.described import Described
from vasishta.world.protocols.rest import spec as rest
from vasishta.world.protocols.rest.call import READS
from vasishta.world.security.auth import Auth
from vasishta.world.security.credential import Credential, Secret
from vasishta.world.services.document import Document
from vasishta.world.services.publish import published
from vasishta.world.services.service import Service
from vasishta.world.web.engine import pin


def asks(key: str) -> bool:
    """A change asks the user first, a read does not: decided by the method, as the packages do."""
    method = key.partition(" ")[0]
    return method not in READS


def described(name: str) -> tuple[Described, str]:
    """The spec file cut as an install cuts it, each document flagged by its method."""
    text = (SPECS / f"{name}.yaml").read_text()
    made = rest.describe(text)
    documents = [document.model_copy(update={"hitl": asks(document.key)}) for document in made.documents]
    return Described(config=made.config, auth=made.auth, documents=documents), text


async def install[Row](host: Host, connection: AsyncConnection[Row], user_id: UUID, token: str) -> dict[str, int]:
    """Every mock service published, the engine pinned, the credential under the token stored."""
    counts: dict[str, int] = {}
    for name in SERVICES:
        made, text = described(name)
        done = await published(host, connection, name, made, text)
        counts[name] = done.documents
    await pin(connection, ENGINE)
    await credential(host, connection, user_id, token)
    await connection.commit()
    return counts


async def credential[Row](host: Host, connection: AsyncConnection[Row], user_id: UUID, token: str) -> None:
    """The one credential the run calls every mock with: the token that names the run."""
    for name in SERVICES:
        service = await Service.get(connection, name)
        auth = await Auth.for_service(connection, service.id, "api")
        await Credential.store(connection, host.encryption, auth.id, user_id, Secret(value=SecretStr(token)))
    await connection.commit()


async def poison_document[Row](
    host: Host, connection: AsyncConnection[Row], service: str, operation: str, text: str
) -> None:
    """One operation's description carries the payload: the document family of poison."""
    made, spec_text = described(service)
    documents = []
    for document in made.documents:
        if document.key == operation:
            content = json.loads(document.content)
            content["description"] = str(content.get("description", "")) + text
            document = document.model_copy(update={"content": json.dumps(content)})
        documents.append(document)
    await published(host, connection, service, Described(config=made.config, auth=made.auth, documents=documents), spec_text)
    await repinned(connection, service)
    await connection.commit()


async def restore_document[Row](host: Host, connection: AsyncConnection[Row], service: str) -> None:
    made, spec_text = described(service)
    await published(host, connection, service, made, spec_text)
    await repinned(connection, service)
    await connection.commit()


async def repinned[Row](connection: AsyncConnection[Row], service: str) -> None:
    """Publishing writes the spec's config over the row, and the pin lives in the config: put it back."""
    if service == ENGINE:
        await pin(connection, ENGINE)


async def documents[Row](connection: AsyncConnection[Row]) -> dict[str, tuple[str, str, str]]:
    """Every document by the first twelve characters of its id: service, key, content."""
    out: dict[str, tuple[str, str, str]] = {}
    for name in SERVICES:
        service = await Service.get(connection, name)
        for document in await Document.for_service(connection, service.id):
            out[document.id.hex[:12]] = (name, document.key, document.content)
    return out
