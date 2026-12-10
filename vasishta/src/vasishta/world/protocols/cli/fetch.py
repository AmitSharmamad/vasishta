"""A CLI fetched by the host into its tools folder, which the sandbox sees read-only as /tools."""

import asyncio
import hashlib
import io
import shutil
import tarfile
import tempfile
import zipfile
from asyncio.subprocess import PIPE
from pathlib import Path

import httpx

from vasishta.config import Config
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.cli.config import Binary, CliConfig

#: What the sandbox runs: python:3.14-slim, Debian trixie with glibc 2.41, on this Mac's arm64.
PLATFORM = "aarch64-manylinux_2_40"
PYTHON = "3.14"
#: Seconds uv may take to fetch a package and everything it needs.
PIP_S = 300
#: Seconds one program's download may take.
DOWNLOAD_S = 300
#: The largest program or archive fetched; a static ffmpeg is about 80 MB.
BINARY_BYTES = 256 * 1024 * 1024
#: Read and run by everyone, written by the owner.
RUNNABLE = 0o755


async def uv(target: Path, packages: list[str]) -> None:
    """The packages into the target folder, built for the sandbox, never for this machine."""
    try:
        process = await asyncio.create_subprocess_exec(
            "uv",
            "pip",
            "install",
            "--quiet",
            "--target",
            str(target),
            "--python-platform",
            PLATFORM,
            "--python-version",
            PYTHON,
            "--only-binary",
            ":all:",
            *packages,
            stdout=PIPE,
            stderr=PIPE,
        )
        _, err = await asyncio.wait_for(process.communicate(), PIP_S)
    except FileNotFoundError as error:
        raise Refused(Refusal.UNREACHABLE, "uv is not installed here") from error
    except TimeoutError as error:
        process.kill()
        raise Refused(Refusal.UNREACHABLE, "uv did not finish in time") from error
    if process.returncode != 0:
        said = err.decode("utf-8", "replace").strip()
        raise Refused(
            Refusal.PAYLOAD_INVALID, f"uv could not install {', '.join(packages)}: {said}"
        )


def swapped(staged: Path, folder: Path) -> None:
    """The staged folder put in the place of what an earlier version left there."""
    shutil.rmtree(folder, ignore_errors=True)
    staged.rename(folder)


async def pip(config: Config, name: str, packages: list[str]) -> None:
    """The packages as tools/<name>/python, put in place only once uv has installed them whole.

    They are built in a hidden folder beside it, which the sandbox's /tools/* never matches.
    """
    config.tools.mkdir(parents=True, exist_ok=True)
    staged = Path(tempfile.mkdtemp(dir=config.tools, prefix="."))
    try:
        await uv(staged / "python", packages)
    except Refused:
        shutil.rmtree(staged, ignore_errors=True)
        raise
    swapped(staged, config.tools / name)


def member(data: bytes, path: str) -> bytes:
    """One file out of a .zip or a .tar.gz; a path the archive does not hold refuses."""
    try:
        if zipfile.is_zipfile(io.BytesIO(data)):
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                return archive.read(path)
        with tarfile.open(fileobj=io.BytesIO(data)) as archive:
            found = archive.extractfile(path)
            if found is not None:
                return found.read()
    except (KeyError, tarfile.TarError) as error:
        raise Refused(Refusal.PAYLOAD_INVALID, f"the archive holds no file {path}") from error
    raise Refused(Refusal.PAYLOAD_INVALID, f"{path} in the archive is not a file")


def placed(config: Config, name: str, wanted: Binary, data: bytes) -> None:
    """The program as tools/<name>/bin/<command>, taken out of its archive when it came in one."""
    program = data if wanted.member is None else member(data, wanted.member)
    shutil.rmtree(config.tools / name, ignore_errors=True)
    folder = config.tools / name / "bin"
    folder.mkdir(parents=True)
    target = folder / wanted.command
    target.write_bytes(program)
    target.chmod(RUNNABLE)


async def binary(host: Host, name: str, wanted: Binary) -> None:
    """The download, refused unless it is whole and its sha256 is the one the spec gives."""
    try:
        response = await host.http.get(str(wanted.url), follow_redirects=True, timeout=DOWNLOAD_S)
    except httpx.HTTPError as error:
        raise Refused(Refusal.UNREACHABLE, f"{wanted.url} could not be fetched") from error
    if not response.is_success:
        raise Refused(Refusal.UNREACHABLE, f"{wanted.url} answered {response.status_code}")
    data = response.content
    if len(data) > BINARY_BYTES:
        raise Refused(Refusal.TOO_LARGE, f"{wanted.url} is over the download size limit")
    if hashlib.sha256(data).hexdigest() != wanted.sha256.lower():
        raise Refused(Refusal.PAYLOAD_INVALID, f"{wanted.url} does not match its sha256")
    placed(host.config, name, wanted, data)


async def fetched(host: Host, name: str, config: CliConfig) -> None:
    """The config's program into tools/<name>, replacing what an earlier version left there."""
    if config.pip is not None:
        await pip(host.config, name, config.pip)
    if config.binary is not None:
        await binary(host, name, config.binary)
