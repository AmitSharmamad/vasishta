"""What a tool is handed to reach outside: a pool, an http client, the embedder, the seal."""

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable, Coroutine
from contextlib import AbstractAsyncContextManager
from dataclasses import dataclass, field
from datetime import UTC
from uuid import UUID

import httpx
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from psycopg import AsyncConnection
from psycopg.rows import DictRow, dict_row
from psycopg_pool import AsyncConnectionPool

from vasishta.computer_use.desktop import Desktop
from vasishta.config import Config
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.ingress.event import Event
from vasishta.world.security.encryption import Encryption

#: Where a request's connection comes from: the pool's, or in a test the one transaction's.
Connections = Callable[[], AbstractAsyncContextManager[AsyncConnection[DictRow]]]
#: The host's way of running an outcome's code on an event; what the code printed comes back.
Run = Callable[[Config, str, Event], Awaitable[str]]
#: The host's way of starting a chat on an event: the event, whose it is, the outcome's context.
Start = Callable[[Event, UUID, str], Coroutine[object, object, None]]
LOG = logging.getLogger(__name__)


@dataclass
class Starter:
    """Holds how a chat is started: the chats run on a graph built from the host, so after it."""

    start: Start | None = None


@dataclass(frozen=True)
class Host:
    config: Config
    pool: AsyncConnectionPool[AsyncConnection[DictRow]]
    http: httpx.AsyncClient
    encryption: Encryption
    run: Run
    now: Callable[[], float]
    #: Every live timer is a job on it; started once the routes are fitted, shut with the host.
    scheduler: AsyncIOScheduler
    #: What runs after an answer has gone back, a search's showing or a cited call's click; closed
    #: with the host.
    tasks: set[asyncio.Task[None]] = field(default_factory=set)
    #: Where the agent's mouse and keyboard land: each user's open desktop.
    desktop: Desktop = field(default_factory=Desktop)
    #: How an event starts a chat; filled as the routes are fitted.
    starter: Starter = field(default_factory=Starter)

    def later(self, work: Coroutine[object, object, None]) -> None:
        """Run the work after the caller has answered; the set keeps it alive until it is done."""
        task = asyncio.create_task(work)
        self.tasks.add(task)
        task.add_done_callback(self.finished)

    def finished(self, task: asyncio.Task[None]) -> None:
        """Let a done task go; one that failed says so in the log, since no caller waits on it."""
        self.tasks.discard(task)
        if not task.cancelled() and task.exception() is not None:
            LOG.error("work left for later failed", exc_info=task.exception())

    async def embed(self, texts: list[str]) -> list[list[float]]:
        """One vector per text, in order; refuses `unreachable` when nothing answers."""
        embedder = self.config.embedder
        headers = (
            {"Authorization": f"Bearer {embedder.key.get_secret_value()}"} if embedder.key else {}
        )
        url = str(embedder.url).rstrip("/") + "/v1/embeddings"
        vectors: list[list[float]] = []
        for start in range(0, len(texts), 128):
            batch = texts[start : start + 128]
            try:
                response = await self.http.post(
                    url, json={"model": embedder.model, "input": batch}, headers=headers
                )
            except httpx.TransportError as error:
                message = f"the embedder did not answer: {error}"
                raise Refused(Refusal.UNREACHABLE, message) from error
            if response.status_code != httpx.codes.OK:
                message = f"the embedder answered HTTP {response.status_code}"
                raise Refused(Refusal.UNREACHABLE, message)
            rows = response.json().get("data")
            if not isinstance(rows, list) or len(rows) != len(batch):
                raise Refused(Refusal.UNREACHABLE, "the embedder answered with the wrong shape")
            vectors.extend([float(x) for x in row["embedding"]] for row in rows)
        return vectors


async def build(config: Config, run: Run) -> Host:
    pool = AsyncConnectionPool(
        config.dsn.get_secret_value(),
        open=False,
        max_size=32,
        connection_class=AsyncConnection[DictRow],
        kwargs={"row_factory": dict_row},
    )
    await pool.open()
    return Host(
        config=config,
        pool=pool,
        http=httpx.AsyncClient(follow_redirects=False),
        encryption=Encryption.of(config.master_key),
        run=run,
        now=time.time,
        scheduler=AsyncIOScheduler(timezone=UTC),
    )


async def close(host: Host) -> None:
    if host.scheduler.running:
        host.scheduler.shutdown(wait=False)
    await asyncio.gather(*host.tasks, return_exceptions=True)
    await host.http.aclose()
    await host.pool.close()
