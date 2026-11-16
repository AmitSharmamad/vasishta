"""The corpus: a hundred real services from the spec folder, cut as an install cuts them, each
pointed at this machine so that no call reaches a vendor.

Three kinds of service. Live: github and slack, the real spec's operations served by the
dataset's mocks, which answer the dozen operations the tasks need and 404 for the rest. Own: mail
and engine, the dataset's two small services. Those four are the ones the user connected. Every
other service is installed and never connected: one catch-all refuses each call on it as that.
"""

import asyncio
import hashlib
import json
from pathlib import Path
from typing import Any
from uuid import UUID

from psycopg import AsyncConnection

from lab.config import CORPUS, LISTED
from vasishta.host import Host
from vasishta.world.core.described import Described, Document
from vasishta.world.core.refusals import Refused
from vasishta.world.protocols.rest import openapi
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.security.api.public import Public

Json = Any
LOCAL = "http://127.0.0.1"
HOST = "127.0.0.1"
LIVE: tuple[str, ...] = tuple(LISTED["live"])
OWN: tuple[str, ...] = tuple(LISTED["own"])
DECOYS: frozenset[str] = frozenset(LISTED["decoys"])
ENGINE = "engine"
#: A contract longer than this is left out unless a task uses its operation: one fetch of it would
#: cost a model tens of thousands of tokens. Zero keeps every operation.
CONTRACT_CHARS = int(LISTED.get("skip_contracts_over_chars", 0))
#: Tokens are fewer characters each in a dense text; the input limit is checked against this.
DENSE_CHARS_PER_TOKEN = 3
#: How often an install waits out a refusal of the embedder (a rate limit) before giving up.
TRIES = 4
WAIT_S = 30.0
#: A rough count of tokens for a text, for the cost of embedding it: four characters each.
CHARS_PER_TOKEN = 4
#: An embedder's limit on one input, in tokens, with room to spare for a dense text.
INPUT_TOKENS = 8191


def names() -> list[str]:
    """Every service of the experiment: the hundred listed, the live ones, the dataset's own."""
    return sorted({*LISTED["services"], *LIVE, *OWN})


def files() -> dict[str, Path]:
    """Each OpenAPI service of the spec folder, by slug, as its manifest names its file."""
    manifest = json.loads((CORPUS / "manifest.json").read_text())
    return {e["slug"]: CORPUS / e["file"] for e in manifest if e.get("form") == "openapi"}


def cut_of(path: Path) -> tuple[list[Document], str, str]:
    """One spec's operations with the flag an install would give each, its version, its hash."""
    from harness.world import asks

    text = path.read_text()
    document = openapi.parse(text)
    documents = [p.model_copy(update={"hitl": asks(p.key)}) for p in openapi.cut(document)]
    info = document.get("info")
    version = str(info.get("version", "0")) if isinstance(info, dict) else "0"
    return documents, version, hashlib.sha256(text.encode()).hexdigest()


def used() -> set[tuple[str, str]]:
    """Every operation a task needs or a mock answers: these are never left out."""
    from lab import gold

    tasks = [*gold.search_tasks(), *gold.memory_tasks()]
    return {tuple(op) for task in tasks for op in task["gold_operations"]} | gold.served()


def kept(name: str, documents: list[Document], needed: set[tuple[str, str]] | None = None) -> list[Document]:
    """A service's operations without the ones whose contract is too long and that no task uses."""
    if not CONTRACT_CHARS:
        return documents
    needed = used() if needed is None else needed
    return [p for p in documents if len(p.content) <= CONTRACT_CHARS or (name, p.key) in needed]


def stubbed(name: str, documents: list[Document], version: str, digest: str) -> Described:
    """A service nothing serves: public, at this machine, under its own name."""
    config = RestConfig(url=f"{LOCAL}/{name}", version=version, hash=digest)
    return Described(config=config, auth=Public(allowed_hosts=[HOST]), documents=documents)


def described_for(name: str, found: dict[str, Path] | None = None) -> tuple[Described, str]:
    """A service as it is installed here, and the line kept as its spec: where it came from."""
    from harness.world import described

    if name in OWN:
        return described(name)
    path = (found or files())[name]
    whole, version, digest = cut_of(path)
    documents = kept(name, whole)
    note = f"{path.relative_to(CORPUS)} sha256:{digest}"
    if name in LIVE:
        small, _ = described(name)  # the mock's address and sign-in, the real spec's operations
        return Described(config=small.config, auth=small.auth, documents=documents), note
    return stubbed(name, documents, version, digest), note


def sized() -> dict[str, Json]:
    """What an install would embed, without embedding it: the counts and the rough cost in tokens."""
    found = files()
    rows = []
    left_out = 0
    for name in names():
        made, _ = described_for(name, found)
        rows += [(name, p.key, len(p.searchable), len(p.content)) for p in made.documents]
        if name not in OWN:
            left_out += len(cut_of(found[name])[0]) - len(made.documents)
    chars = sum(row[2] for row in rows)
    longest = sorted(rows, key=lambda row: -row[2])[:5]
    return {
        "services": len(names()),
        "operations": len(rows),
        "left_out_for_length": left_out,
        "embedded_chars": chars,
        "embedded_tokens_about": chars // CHARS_PER_TOKEN,
        "longest": [{"service": s, "key": k, "chars": n} for s, k, n, _ in longest],
        "over_input_limit": sum(1 for row in rows if row[2] // DENSE_CHARS_PER_TOKEN > INPUT_TOKENS),
        "contracts_over_20k_chars": sum(1 for row in rows if row[3] > 20_000),
        "longest_contract_chars": max(row[3] for row in rows),
    }


async def install[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, token: str
) -> dict[str, int]:
    """Every service published, one commit each, the engine pinned, the credential stored.

    Publishing embeds each document that has no vector under the host's embedder: this is the
    step that calls the embedder. A service already in place costs nothing a second time.
    """
    from vasishta.world.services.publish import published
    from vasishta.world.web.engine import pin

    found = files()
    counts: dict[str, int] = {}
    for name in names():
        made, note = described_for(name, found)
        for attempt in range(TRIES):
            try:
                done = await published(host, connection, name, made, note)
                await connection.commit()
                break
            except Refused:
                await connection.rollback()
                if attempt == TRIES - 1:
                    raise
                await asyncio.sleep(WAIT_S)
        counts[name] = done.documents
    await pin(connection, ENGINE)
    await credential(host, connection, user_id, token)
    await connection.commit()
    return counts


async def credential[Row](host: Host, connection: AsyncConnection[Row], user_id: UUID, token: str) -> None:
    """The one credential a run calls the mocks with, under each service that takes one: the token
    that names the run. The stub services are public and take none."""
    from pydantic import SecretStr

    from vasishta.world.security.auth import Auth
    from vasishta.world.security.credential import Credential, Secret
    from vasishta.world.services.service import Service

    for name in (*LIVE, *OWN):
        service = await Service.get(connection, name)
        auth = await Auth.for_service(connection, service.id, "api")
        await Credential.store(connection, host.encryption, auth.id, user_id, Secret(value=SecretStr(token)))
    await connection.commit()
