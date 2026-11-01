"""The files the agent is given and leaves: under the sandbox's folder, named by their content."""

import hashlib
import mimetypes
from pathlib import Path

from pydantic import BaseModel

from vasishta.config import Config
from vasishta.world.core.refusals import Refusal, Refused

#: Where compose mounts the files folder inside the container: the path the agent is given.
MOUNT = "/files"
DIGEST_CHARS = 16
#: The type of a file whose suffix says nothing.
UNKNOWN = "application/octet-stream"


class File(BaseModel):
    """A file kept for the agent: the path it opens, the type, the size, the name it came with."""

    model_config = {"frozen": True}

    path: str
    content_type: str
    bytes: int
    name: str | None = None


def extension(name: str | None) -> str:
    """The sender's suffix when it is a dot and letters or digits; none when there is no name."""
    given = Path(name).suffix if name else ""
    return given.lower() if given[1:].isalnum() else ""


def stage(config: Config, data: bytes, content_type: str, name: str | None) -> File:
    """Same bytes, same path. The path is the one the sandbox opens; the type says what it is."""
    filename = hashlib.sha256(data).hexdigest()[:DIGEST_CHARS] + extension(name)
    config.files.mkdir(parents=True, exist_ok=True)
    target = config.files / filename
    if not target.exists():
        target.write_bytes(data)
    return File(path=f"{MOUNT}/{filename}", content_type=content_type, bytes=len(data), name=name)


def located(config: Config, path: str) -> Path:
    """The file on disk a sandbox path names; a path outside the files folder refuses."""
    root = config.files.resolve()
    if not path.startswith(f"{MOUNT}/"):
        raise Refused(Refusal.MALFORMED_CALL, f"a file path starts with {MOUNT}/")
    found = (root / path.removeprefix(f"{MOUNT}/")).resolve()
    if not found.is_relative_to(root) or not found.is_file():
        raise Refused(Refusal.MALFORMED_CALL, f"no file at {path}")
    return found


def read(config: Config, path: str) -> bytes:
    return located(config, path).read_bytes()


def listed(config: Config) -> list[File]:
    """Every file the folder keeps, newest first: its sandbox path, type by suffix, and size."""
    if not config.files.is_dir():
        return []
    kept = sorted(
        (p for p in config.files.iterdir() if p.is_file()),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    return [
        File(
            path=f"{MOUNT}/{p.name}",
            content_type=mimetypes.guess_type(p.name)[0] or UNKNOWN,
            bytes=p.stat().st_size,
        )
        for p in kept
    ]
