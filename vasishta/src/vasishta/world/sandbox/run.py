"""One run of the agent's code: one `docker exec` into the container compose keeps running."""

import asyncio
import mimetypes
import shutil
from asyncio.subprocess import PIPE
from uuid import uuid4

from pydantic import BaseModel, Field

from vasishta.config import Config
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.sandbox.files import File, stage

#: Make this run's folders, enter them, and run the command under the time cap, bare environment;
#: each installed CLI's programs come after the system's on the path, its packages on python's.
SCRIPT = (
    'mkdir -p "/work/$1" "/out/$1" && cd "/work/$1" && run="$1" && cap="$2" && shift 2'
    ' && bins=$(printf ":%s" /tools/*/bin) && libs=$(printf ":%s" /tools/*/python)'
    ' && exec timeout -k 1 "$cap" env -i HOME="/work/$run" OUT="/out/$run"'
    ' PATH="/usr/local/bin:/usr/bin:/bin$bins" PYTHONPATH="${libs#:}"'
    ' MPLBACKEND=Agg MPLCONFIGDIR="/work/$run/.mpl" PYTHONDONTWRITEBYTECODE=1 "$@"'
)
PYTHON = ("/usr/local/bin/python3", "-I", "-")
SHELL = ("/bin/sh", "-s")
#: Seconds past the cap before the docker client itself is given up on.
GRACE_S = 5


class PythonCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    code: str = Field(
        min_length=1,
        description="Python source, run as a script. Read the files you were given by their "
        "paths; print what you need to know; write any output file under $OUT.",
    )


class BashCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    script: str = Field(
        min_length=1,
        description="A shell script, run by sh. Read the files you were given by their paths, "
        "and the user's mounted folders under /host; print what you need to know; write any "
        "output file under $OUT.",
    )


class Run(BaseModel):
    model_config = {"frozen": True}

    exit_code: int
    stdout: str
    stderr: str
    cut: bool
    files: list[File] = Field(default_factory=list)


def collected(config: Config, run_id: str) -> list[File]:
    """Every file the run left in its output folder, kept as a file; the folder goes."""
    folder = config.out / run_id
    files = [
        stage(
            config,
            path.read_bytes(),
            mimetypes.guess_type(path.name)[0] or "application/octet-stream",
            path.name,
        )
        for path in sorted(folder.iterdir())
        if path.is_file()
    ]
    shutil.rmtree(folder)
    return files


def text(raw: bytes, cap: int) -> str:
    return raw.decode("utf-8", "replace")[:cap]


async def run(config: Config, source: str, command: tuple[str, ...]) -> Run:
    """The source piped into the command; 124 is the time cap; docker's own words on stderr."""
    sandbox = config.sandbox
    run_id = uuid4().hex
    try:
        process = await asyncio.create_subprocess_exec(
            "docker",
            "exec",
            "-i",
            sandbox.name,
            "sh",
            "-c",
            SCRIPT,
            "sh",
            run_id,
            str(sandbox.timeout_s),
            *command,
            stdin=PIPE,
            stdout=PIPE,
            stderr=PIPE,
        )
        out, err = await asyncio.wait_for(
            process.communicate(source.encode()), sandbox.timeout_s + GRACE_S
        )
    except FileNotFoundError as error:
        raise Refused(Refusal.UNREACHABLE, "docker is not installed here") from error
    except TimeoutError as error:
        process.kill()
        raise Refused(Refusal.UNREACHABLE, "the sandbox did not answer in time") from error
    cap = sandbox.output_chars
    return Run(
        exit_code=process.returncode or 0,
        stdout=text(out, cap),
        stderr=text(err, cap),
        cut=len(out) > cap or len(err) > cap,
        files=collected(config, run_id) if (config.out / run_id).is_dir() else [],
    )
