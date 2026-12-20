"""A package's backend: unpacked and started as the package installs, stopped as it is removed."""

import asyncio
import shlex
import shutil
from asyncio.subprocess import PIPE, STDOUT

from vasishta.config import Config
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.packages.manifest import BACKEND, BackendHalf, Package

#: The file beside the unpacked backend that keeps its two commands, read back at removal.
HALF = "backend.json"
#: Seconds one command may take: a first run builds the backend from its code.
CAP_S = 1800
#: How much of a failed command's own words the refusal carries, from their end.
TAIL = 2000


def unpacked(config: Config, package: Package) -> None:
    """The backend's files and its commands under the backends folder, an earlier version's gone."""
    half = package.manifest.backend
    assert half is not None
    root = config.backends / package.name
    shutil.rmtree(root, ignore_errors=True)
    (root / BACKEND).mkdir(parents=True)
    for path, data in package.backend.items():
        target = root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    (root / HALF).write_text(half.model_dump_json())


async def ran(config: Config, name: str, command: str) -> None:
    """The command run in the package's backend folder; a failure, or the time cap, refuses."""
    try:
        process = await asyncio.create_subprocess_exec(
            *shlex.split(command), cwd=config.backends / name / BACKEND, stdout=PIPE, stderr=STDOUT
        )
        said, _ = await asyncio.wait_for(process.communicate(), CAP_S)
    except FileNotFoundError as error:
        message = f"`{command}` names a program that is not installed here"
        raise Refused(Refusal.UNREACHABLE, message) from error
    except TimeoutError as error:
        process.kill()
        raise Refused(Refusal.UNREACHABLE, f"`{command}` did not end in time") from error
    if process.returncode != 0:
        words = said.decode("utf-8", "replace")[-TAIL:]
        raise Refused(Refusal.UNREACHABLE, f"`{command}` failed: {words}")


async def started(config: Config, package: Package) -> None:
    """The backend unpacked and its run command ended well, before anything else is written."""
    half = package.manifest.backend
    assert half is not None
    unpacked(config, package)
    await ran(config, package.name, half.run)


async def stopped(config: Config, name: str) -> None:
    """An installed backend's stop command run and its folder gone; a package with none is left."""
    root = config.backends / name
    if not (root / HALF).is_file():
        return
    half = BackendHalf.model_validate_json((root / HALF).read_text())
    await ran(config, name, half.stop)
    shutil.rmtree(root)
