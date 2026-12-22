"""A decision model's server of the tests' own: one answer to every ask, and what was asked."""

import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field

from pydantic import HttpUrl, JsonValue, SecretStr

from vasishta.config import Judge

MODEL = "m-1"
KEY = "k"
#: A port of this machine where nothing listens.
SILENT = 9


@dataclass(frozen=True)
class Asked:
    path: str
    headers: dict[str, str]
    body: JsonValue


@dataclass
class Vendor:
    """Answers every ask with one status and body, and keeps what it was asked."""

    status: int
    body: JsonValue
    seen: list[Asked] = field(default_factory=list)

    async def serve(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        """One request per connection, read by the HTTP/1.1 rules."""
        request = (await reader.readuntil(b"\r\n\r\n")).decode()
        first, *lines = request.split("\r\n")
        headers = {k.lower(): v for k, _, v in (line.partition(": ") for line in lines if line)}
        sent = await reader.readexactly(int(headers["content-length"]))
        self.seen.append(Asked(path=first.split(" ")[1], headers=headers, body=json.loads(sent)))
        answer = json.dumps(self.body).encode()
        head = [
            f"HTTP/1.1 {self.status} X",
            "Content-Type: application/json",
            f"Content-Length: {len(answer)}",
            "Connection: close",
        ]
        writer.write(("\r\n".join(head) + "\r\n\r\n").encode() + answer)
        await writer.drain()
        writer.close()


@asynccontextmanager
async def serving(vendor: Vendor) -> AsyncIterator[int]:
    """The port the vendor answers on."""
    server = await asyncio.start_server(vendor.serve, "127.0.0.1", 0)
    try:
        yield server.sockets[0].getsockname()[1]
    finally:
        server.close()


def answering(numbers: dict[str, float]) -> JsonValue:
    """Each question answered with its number, as Jev writes it."""
    return {
        "model": MODEL,
        "answers": {name: {"type": "noul", "noul": number} for name, number in numbers.items()},
    }


def pinned(provider: str, port: int) -> Judge:
    """A judge of this provider at a port of this machine, with a key."""
    url = HttpUrl(f"http://127.0.0.1:{port}")
    return Judge(model=f"{provider}:{MODEL}", url=url, key=SecretStr(KEY))
