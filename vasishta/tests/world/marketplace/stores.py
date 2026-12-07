"""A marketplace made in memory for the tests: its files by path, and a catalog of one package."""

import json
from dataclasses import dataclass, field

from pydantic import HttpUrl

from tests.world.fakes import Embedder, Receive, Scope, Send, reply
from tests.world.packages.zips import APP, FILES, MANIFEST, digest

ADDRESS = HttpUrl("http://store.test/main")
FILE = "dist/things-1.2.0.agent"


@dataclass
class Store:
    """Answers each file under the address by its path, and the embedder's path as it does."""

    files: dict[str, bytes] = field(default_factory=dict)
    embedder: Embedder = field(default_factory=Embedder)
    seen: list[tuple[str, str | None]] = field(default_factory=list)

    async def app(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = str(scope["path"])
        if path == "/v1/embeddings":
            await self.embedder.app(scope, receive, send)
            return
        raw = scope["headers"]
        assert isinstance(raw, list)
        headers = {name.decode(): value.decode() for name, value in raw}
        self.seen.append((path, headers.get("authorization")))
        data = self.files.get(path.removeprefix("/main/"))
        if data is None:
            await reply(send, 404, b"text/plain", b"not found")
        else:
            await reply(send, 200, b"application/octet-stream", data)


def listed(data: bytes, **changes: object) -> dict[str, object]:
    """The things package as a catalog lists it, for these bytes, with some fields changed."""
    service = {"auth": "key", "documents": 2, "sha256": digest(FILES["service/service.json"])}
    made = {
        "name": MANIFEST["name"],
        "version": MANIFEST["version"],
        "description": MANIFEST["description"],
        "domain": "Productivity",
        "service": service,
        "app": {"opens": APP["opens"], "default_for": APP["default_for"]},
        "file": FILE,
        "bytes": len(data),
        "sha256": digest(data),
    }
    return {**made, **changes}


def catalog(*packages: dict[str, object]) -> bytes:
    return json.dumps({"packages": list(packages)}).encode()
