"""What the deployment sets, read once from the environment. The only file that reads it.

A `.env` beside pyproject.toml fills in what the shell leaves unset, one KEY=VALUE a line.
"""

import os
from pathlib import Path

from pydantic import BaseModel, HttpUrl, SecretStr


class Sandbox(BaseModel):
    """The one container compose keeps running, always; its limits live in compose.yaml."""

    model_config = {"frozen": True}

    name: str = "vasishta-sandbox"
    timeout_s: int = 30
    output_chars: int = 16_000


class Embedder(BaseModel):
    model_config = {"frozen": True}

    model: str
    url: HttpUrl
    key: SecretStr | None = None
    #: How alike two searches' vectors must be to count as one search asked again: a cosine, whose
    #: scale is the model's, so another model sets its own. Measured on real reworded queries.
    alike: float = 0.7


class Judge(BaseModel):
    """The decision model that judges a cited call: pinned by exact id, so a judgment replays."""

    model_config = {"frozen": True}

    #: As `<provider>:<model>`: jev, openai or gemini, then the model's exact id.
    model: str
    url: HttpUrl | None = None
    #: None short-circuits the judge: cited calls are logged unjudged until the key is set.
    key: SecretStr | None = None
    timeout_s: float = 10.0


class Config(BaseModel):
    """All of it. With `hitl` off, no call waits for a yes and the judge only scores it."""

    model_config = {"frozen": True}

    dsn: SecretStr
    master_key: SecretStr
    public_url: HttpUrl
    embedder: Embedder
    #: None means cited calls are logged unjudged.
    judge: Judge | None = None
    #: The model a chat runs on unless its turn names one, as `<provider>:<model>`.
    model: str
    #: The keys of OpenRouter's models, then of those called direct; None leaves a provider's
    #: models listed, and a turn on one fails until its key is set.
    model_key: SecretStr | None = None
    anthropic_key: SecretStr | None = None
    openai_key: SecretStr | None = None
    gemini_key: SecretStr | None = None
    #: How long one request to the model may take before the turn fails; a stream that keeps
    #: sending tokens is alive, a quiet one is not.
    model_timeout_s: int = 300
    sandbox: Sandbox = Sandbox()
    #: How many memories of each kind are shown before each model call, nearest first.
    injected: int = 3
    #: The files the host keeps for the agent, and where a sandbox run leaves its outputs.
    files: Path = Path("files")
    out: Path = Path("out")
    #: Where a package's app files, served at /apps, and its backend's files are unpacked.
    apps: Path = Path("apps")
    backends: Path = Path("backends")
    #: Where an installed CLI is fetched, one folder per CLI, seen by the sandbox as /tools.
    tools: Path = Path("tools")
    marketplace: HttpUrl | Path | None = None
    marketplace_key: SecretStr | None = None
    marketplace_fresh_s: int = 3600
    #: The key of Tinyfish, the default engine of the web tool, stored at boot for every user.
    tinyfish_key: SecretStr | None = None
    #: Where the server listens.
    address: str = "127.0.0.1"
    port: int = 8000
    response_chars: int = 16_000
    #: The context window the model is told its fill against, tokens.
    #: TODO: the model's own limit, once the provider says it, instead of one number for all.
    window_tokens: int = 512_000
    #: Whether the model pages its own window, and runs its chats as processes, which need it.
    window: bool = True
    process: bool = True
    #: Whether memories are shown to the model unasked before each of its calls; off, it recalls
    #: by hand and what it names is still counted. A block costs tokens, so this is a choice.
    inject: bool = True
    #: Whether the agent has a memory: the tools that work on it and their part of what it is told.
    memory: bool = True
    hitl: bool = True
    #: How long a sign-in lasts before the user signs in again.
    token_days: int = 30
    #: The admin's sign-in, made at boot on a fresh installation; the only user who adds others.
    admin_username: str = "admin"
    #: How long a webhook call waits for the vendor's handshake before answering as it stands.
    handshake_wait_s: float = 15.0
    body_bytes: int = 64 * 1024 * 1024
    spec_bytes: int = 16 * 1024 * 1024
    package_bytes: int = 64 * 1024 * 1024
    event_bytes: int = 1024 * 1024


ENV_FILE = Path(__file__).parents[2] / ".env"


def dotenv(path: Path = ENV_FILE) -> None:
    """Set each KEY=VALUE line the shell has not set; blank values and comments are skipped."""
    if not path.is_file():
        return
    for line in path.read_text().splitlines():
        if line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        if value and name not in os.environ:
            os.environ[name] = value


def given(names: dict[str, str]) -> dict[str, str]:
    """The fields whose environment name is set; a missing or blank one is reported as missing."""
    return {field: os.environ[name] for field, name in names.items() if os.environ.get(name)}


def load() -> Config:
    """Build the config from the environment; a missing or malformed value stops the boot."""
    dotenv()
    top = given(
        {
            "dsn": "VASISHTA_DSN",
            "master_key": "VASISHTA_MASTER_KEY",
            "public_url": "VASISHTA_PUBLIC_URL",
            "model": "VASISHTA_MODEL",
            "model_key": "VASISHTA_MODEL_KEY",
            "anthropic_key": "VASISHTA_ANTHROPIC_KEY",
            "openai_key": "VASISHTA_OPENAI_KEY",
            "gemini_key": "VASISHTA_GEMINI_KEY",
            "model_timeout_s": "VASISHTA_MODEL_TIMEOUT_S",
            "window": "VASISHTA_WINDOW",
            "process": "VASISHTA_PROCESS",
            "inject": "VASISHTA_MEMORY_INJECT",
            "memory": "VASISHTA_MEMORY",
            "hitl": "VASISHTA_HITL",
            "admin_username": "VASISHTA_ADMIN_USERNAME",
            "marketplace": "VASISHTA_MARKETPLACE",
            "marketplace_key": "VASISHTA_MARKETPLACE_KEY",
            "tinyfish_key": "VASISHTA_TINYFISH_KEY",
        }
    )
    embedder = given(
        {
            "model": "VASISHTA_EMBEDDER_MODEL",
            "url": "VASISHTA_EMBEDDER_URL",
            "key": "VASISHTA_EMBEDDER_KEY",
            "alike": "VASISHTA_EMBEDDER_ALIKE",
        }
    )
    judge = given(
        {"model": "VASISHTA_JUDGE_MODEL", "url": "VASISHTA_JUDGE_URL", "key": "VASISHTA_JUDGE_KEY"}
    )
    sandbox = given({"name": "VASISHTA_SANDBOX"})
    return Config.model_validate(
        {**top, "embedder": embedder, "judge": judge or None, "sandbox": sandbox}
    )
