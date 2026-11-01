"""What every user starts with: memories.json, written as their memories when they are made."""

import json
from pathlib import Path
from uuid import UUID

from psycopg import AsyncConnection
from pydantic import BaseModel

from vasishta.host import Host
from vasishta.kernel.memory.call import Kind
from vasishta.kernel.memory.memory import Memory

FILE = Path(__file__).with_name("memories.json")


class Seed(BaseModel):
    """One memory every user begins with."""

    model_config = {"frozen": True}

    kind: Kind
    body: str


def load(path: Path = FILE) -> tuple[Seed, ...]:
    return tuple(Seed.model_validate(row) for row in json.loads(path.read_text()))


SEEDS = load()


async def sown[Row](host: Host, connection: AsyncConnection[Row], user_id: UUID) -> list[Memory]:
    """The seeds embedded and written as the new user's memories; the embedder must answer."""
    vectors = await host.embed([seed.body for seed in SEEDS])
    return [
        await Memory.write(connection, user_id, seed.kind, seed.body, vector)
        for seed, vector in zip(SEEDS, vectors, strict=True)
    ]
