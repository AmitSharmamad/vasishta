"""The host, with every text it has embedded kept: a stream never pays twice for one text, and the
replay finds each query's vector without asking the embedder again."""

import json
from dataclasses import dataclass, field, fields
from pathlib import Path

from lab.config import RUNS
from vasishta.host import Host

CACHE = RUNS / "cache"


def path_of(model: str) -> Path:
    return CACHE / f"{model.replace('/', '_')}.jsonl"


def loaded(model: str) -> dict[str, list[float]]:
    """Every text kept for this embedder, with its vector; none when nothing is kept yet."""
    path = path_of(model)
    if not path.exists():
        return {}
    kept = {}
    for line in path.read_text().splitlines():
        if line.strip():
            row = json.loads(line)
            kept[row["text"]] = row["vector"]
    return kept


@dataclass(frozen=True)
class Cached(Host):
    kept: dict[str, list[float]] = field(default_factory=dict)

    async def embed(self, texts: list[str]) -> list[list[float]]:
        """One vector per text, in order; only the texts not kept go to the embedder."""
        missing = list(dict.fromkeys(t for t in texts if t not in self.kept))
        if missing:
            vectors = await super().embed(missing)
            CACHE.mkdir(parents=True, exist_ok=True)
            with path_of(self.config.embedder.model).open("a") as out:
                for text, vector in zip(missing, vectors, strict=True):
                    self.kept[text] = vector
                    out.write(json.dumps({"text": text, "vector": vector}) + "\n")
        return [self.kept[t] for t in texts]


def cached(host: Host) -> Cached:
    """The same host, keeping what it embeds."""
    parts = {f.name: getattr(host, f.name) for f in fields(host)}
    return Cached(**parts, kept=loaded(host.config.embedder.model))
