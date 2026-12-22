"""What the server was booted with, told back with every secret masked."""

from dataclasses import dataclass
from urllib.parse import urlsplit

from fastapi import APIRouter
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, SecretStr

from vasishta.agent.providers.langchain.agent import prompt
from vasishta.agent.providers.langchain.model import MODELS
from vasishta.config import Config

#: How much of a key is shown: its last characters, never more.
TAIL = 4


def tail(secret: SecretStr | None) -> str | None:
    """The key's last characters behind an ellipsis, or none when it is not set."""
    if secret is None:
        return None
    value = secret.get_secret_value()
    return f"…{value[-TAIL:]}" if len(value) > TAIL else "…"


def without_password(dsn: SecretStr) -> str:
    """The database address with its password cut out: scheme, user, host, port, database."""
    parts = urlsplit(dsn.get_secret_value())
    user = f"{parts.username}@" if parts.username else ""
    port = f":{parts.port}" if parts.port else ""
    return f"{parts.scheme}://{user}{parts.hostname or ''}{port}{parts.path}"


class Settings(BaseModel):
    """The config as a page may show it."""

    model_config = {"frozen": True}

    model: str
    models: list[str]
    model_key: str | None
    model_timeout_s: int
    embedder_model: str
    embedder_url: str
    embedder_key: str | None
    #: None throughout when no judge is pinned: cited calls are then logged unjudged.
    judge_model: str | None
    judge_url: str | None
    judge_key: str | None
    public_url: str
    address: str
    port: int
    files: str
    out: str
    dsn: str
    master_key: bool
    sandbox: str
    sandbox_timeout_s: int
    sandbox_output_chars: int
    response_chars: int
    window_tokens: int
    #: Whether memories are shown to the model unasked before each call.
    inject: bool
    body_bytes: int
    spec_bytes: int
    event_bytes: int


@dataclass(frozen=True)
class Shown:
    config: Config

    def routes(self) -> APIRouter:
        """What the server was booted with and what the model is told, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/settings", self.settings, methods=["GET"])
        route("/instructions", self.instructions, methods=["GET"])
        return router

    async def instructions(self) -> PlainTextResponse:
        """GET /instructions: what the model is told, as the user may read it."""
        c = self.config
        told = prompt(window=c.window, process=c.process, inject=c.inject, memory=c.memory)
        return PlainTextResponse(told)

    async def settings(self) -> Settings:
        """GET /settings: the deployment's values, keys as tails, the password cut out."""
        c = self.config
        return Settings(
            model=c.model,
            models=list(MODELS),
            model_key=tail(c.model_key),
            embedder_model=c.embedder.model,
            embedder_url=str(c.embedder.url),
            embedder_key=tail(c.embedder.key),
            judge_model=c.judge.model if c.judge else None,
            judge_url=str(c.judge.url) if c.judge and c.judge.url else None,
            judge_key=tail(c.judge.key) if c.judge else None,
            public_url=str(c.public_url),
            address=c.address,
            port=c.port,
            files=str(c.files),
            out=str(c.out),
            dsn=without_password(c.dsn),
            master_key=bool(c.master_key.get_secret_value()),
            sandbox=c.sandbox.name,
            sandbox_timeout_s=c.sandbox.timeout_s,
            model_timeout_s=c.model_timeout_s,
            sandbox_output_chars=c.sandbox.output_chars,
            response_chars=c.response_chars,
            window_tokens=c.window_tokens,
            inject=c.inject,
            body_bytes=c.body_bytes,
            spec_bytes=c.spec_bytes,
            event_bytes=c.event_bytes,
        )
