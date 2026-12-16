"""A CLI's program fetched into the tools folder: checked, unpacked, installed, updated, removed."""

import hashlib
import io
import json
import tarfile
import zipfile
from pathlib import Path

import pytest

from tests.conftest import Connection
from tests.world.fakes import USER, Receive, Release, Scope, Send, host_for, reply, unheard
from tests.world.packages.zips import manifest, packed
from vasishta.agent.tools.world.install import install
from vasishta.agent.tools.world.uninstall import uninstall
from vasishta.agent.tools.world.update import update
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.cli.config import CliConfig
from vasishta.world.protocols.cli.fetch import RUNNABLE, fetched, member, pip
from vasishta.world.protocols.cli.spec import describe
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.document import Document
from vasishta.world.services.install import InstallCall, Spec
from vasishta.world.services.service import Service
from vasishta.world.services.uninstall import UninstallCall
from vasishta.world.services.update import UpdateCall

PROGRAM = b"#!/bin/sh\necho found\n"
LATER = b"#!/bin/sh\necho found again\n"
COMMANDS = [{"name": "rg", "usage": "rg PATTERN /host/notes  finds the lines that match"}]


def spec(data: bytes, **binary: object) -> str:
    wanted = {
        "url": "http://release.test/rg",
        "sha256": hashlib.sha256(data).hexdigest(),
        "command": "rg",
        **binary,
    }
    return json.dumps({"version": "14.1.1", "commands": COMMANDS, "binary": wanted})


def config(text: str) -> CliConfig:
    made = describe(text).config
    assert isinstance(made, CliConfig)
    return made


def archived(path: str, data: bytes) -> bytes:
    held = io.BytesIO()
    with tarfile.open(fileobj=held, mode="w:gz") as archive:
        entry = tarfile.TarInfo(path)
        entry.size = len(data)
        archive.addfile(entry, io.BytesIO(data))
    return held.getvalue()


def foldered(path: str) -> bytes:
    """An archive that holds a folder by this name, and no file."""
    held = io.BytesIO()
    with tarfile.open(fileobj=held, mode="w:gz") as archive:
        entry = tarfile.TarInfo(path)
        entry.type = tarfile.DIRTYPE
        archive.addfile(entry)
    return held.getvalue()


def wheel(folder: Path) -> Path:
    """The smallest package uv installs: one module and what a wheel says of itself."""
    made = folder / "hello-1.0-py3-none-any.whl"
    about = "hello-1.0.dist-info"
    with zipfile.ZipFile(made, "w") as archive:
        archive.writestr("hello.py", "print('hi')")
        archive.writestr(f"{about}/METADATA", "Metadata-Version: 2.1\nName: hello\nVersion: 1.0\n")
        archive.writestr(
            f"{about}/WHEEL", "Wheel-Version: 1.0\nRoot-Is-Purelib: true\nTag: py3-none-any\n"
        )
        archive.writestr(f"{about}/RECORD", "")
    return made


async def missing(scope: Scope, receive: Receive, send: Send) -> None:
    """A release that is not there."""
    del scope, receive
    await reply(send, 404, b"text/plain", b"not found")


def host_serving(data: bytes, encryption: Encryption, folder: Path) -> Host:
    return host_for(Release(data).app, encryption, files=folder, tools=folder / "tools")


async def test_a_program_is_written_runnable_under_its_command(
    encryption: Encryption, folder: Path
) -> None:
    host = host_serving(PROGRAM, encryption, folder)
    await fetched(host, "ripgrep", config(spec(PROGRAM)))
    written = folder / "tools" / "ripgrep" / "bin" / "rg"
    assert written.read_bytes() == PROGRAM
    assert written.stat().st_mode & 0o777 == RUNNABLE


async def test_a_program_inside_a_tar_gz_is_taken_out_of_it(
    encryption: Encryption, folder: Path
) -> None:
    data = archived("ripgrep-14.1.1/rg", PROGRAM)
    host = host_serving(data, encryption, folder)
    await fetched(host, "ripgrep", config(spec(data, member="ripgrep-14.1.1/rg")))
    assert (folder / "tools" / "ripgrep" / "bin" / "rg").read_bytes() == PROGRAM


async def test_a_download_that_does_not_match_its_sha256_refuses_and_writes_nothing(
    encryption: Encryption, folder: Path
) -> None:
    host = host_serving(b"something else", encryption, folder)
    with pytest.raises(Refused) as raised:
        await fetched(host, "ripgrep", config(spec(PROGRAM)))
    assert raised.value.refusal is Refusal.PAYLOAD_INVALID
    assert not (folder / "tools" / "ripgrep").exists()


async def test_install_fetches_the_program_and_uninstall_takes_it_away(
    encryption: Encryption, folder: Path, connection: Connection
) -> None:
    host = host_serving(PROGRAM, encryption, folder)
    (folder / "rg.json").write_text(spec(PROGRAM))
    call = InstallCall(tool="cli", specs=[Spec(name="ripgrep", file="/files/rg.json")])
    (outcome,) = await install(host, connection, USER, call)
    assert outcome.installed is not None, outcome
    service = await Service.get(connection, "ripgrep")
    assert [d.key for d in await Document.for_service(connection, service.id)] == ["rg"]
    assert (folder / "tools" / "ripgrep" / "bin" / "rg").is_file()
    (removed,) = await uninstall(host, connection, USER, UninstallCall(names=["ripgrep"]))
    assert removed.removed
    assert not (folder / "tools" / "ripgrep").exists()


async def test_a_package_that_holds_a_cli_fetches_its_program(
    encryption: Encryption, folder: Path, connection: Connection
) -> None:
    host = host_serving(PROGRAM, encryption, folder)
    wanted = json.loads(spec(PROGRAM))
    service = {
        "config": {"tool": "cli", "version": "14.1.1", "binary": wanted["binary"]},
        "auth": {"type": "public", "allowed_hosts": ["release.test"]},
        "documents": [
            {"key": "rg", "searchable": "rg: finds lines", "content": "{}", "hitl": False}
        ],
    }
    files = {"service/service.json": json.dumps(service).encode()}
    (folder / "rg.agent").write_bytes(packed(manifest(name="ripgrep", app=None), files))
    (outcome,) = await install(host, connection, USER, InstallCall(packages=["/files/rg.agent"]))
    assert outcome.installed is not None, outcome
    assert (folder / "tools" / "ripgrep" / "bin" / "rg").read_bytes() == PROGRAM


async def test_an_update_fetches_the_new_program(
    encryption: Encryption, folder: Path, connection: Connection
) -> None:
    release = Release(PROGRAM)
    host = host_for(release.app, encryption, files=folder, tools=folder / "tools")
    (folder / "rg.json").write_text(spec(PROGRAM))
    (folder / "later.json").write_text(spec(LATER))
    installing = InstallCall(tool="cli", specs=[Spec(name="ripgrep", file="/files/rg.json")])
    (outcome,) = await install(host, connection, USER, installing)
    assert outcome.installed is not None, outcome
    release.data = LATER
    later = UpdateCall(tool="cli", specs=[Spec(name="ripgrep", file="/files/later.json")])
    (updated,) = await update(host, connection, USER, later)
    assert updated.updated is not None, updated
    assert (folder / "tools" / "ripgrep" / "bin" / "rg").read_bytes() == LATER


async def test_a_failed_pip_install_leaves_the_old_program_in_place(
    encryption: Encryption, folder: Path
) -> None:
    host = host_serving(PROGRAM, encryption, folder)
    kept = folder / "tools" / "csvkit" / "python" / "csvkit.py"
    kept.parent.mkdir(parents=True)
    kept.write_text("kept")
    with pytest.raises(Refused) as raised:
        await pip(host.config, "csvkit", ["not a package name!"])
    assert raised.value.refusal is Refusal.PAYLOAD_INVALID
    assert kept.read_text() == "kept"
    assert [one.name for one in (folder / "tools").iterdir()] == ["csvkit"]


def zipped(path: str, data: bytes) -> bytes:
    held = io.BytesIO()
    with zipfile.ZipFile(held, "w") as archive:
        archive.writestr(path, data)
    return held.getvalue()


async def test_a_program_inside_a_zip_is_taken_out_and_one_not_there_refuses(
    encryption: Encryption, folder: Path
) -> None:
    data = zipped("rg/rg", PROGRAM)
    host = host_serving(data, encryption, folder)
    await fetched(host, "ripgrep", config(spec(data, member="rg/rg")))
    assert (folder / "tools" / "ripgrep" / "bin" / "rg").read_bytes() == PROGRAM
    for held, path in ((data, "gone"), (archived("rg", PROGRAM), "gone")):
        with pytest.raises(Refused, match="holds no file gone"):
            member(held, path)
    with pytest.raises(Refused, match="is not a file"):
        member(foldered("rg"), "rg")


async def test_a_release_that_is_away_or_answers_an_error_is_unreachable(
    encryption: Encryption, folder: Path
) -> None:
    for app, said in ((unheard, "could not be fetched"), (missing, "answered 404")):
        host = host_for(app, encryption, tools=folder / "tools")
        with pytest.raises(Refused, match=said) as raised:
            await fetched(host, "ripgrep", config(spec(PROGRAM)))
        assert raised.value.refusal is Refusal.UNREACHABLE
    assert not (folder / "tools").exists()


async def test_a_package_uv_installs_takes_the_place_of_the_old_one(
    encryption: Encryption, folder: Path
) -> None:
    """A wheel made here, so that nothing is fetched from the internet."""
    host = host_serving(PROGRAM, encryption, folder)
    kept = folder / "tools" / "hello" / "python" / "old.py"
    kept.parent.mkdir(parents=True)
    kept.write_text("old")
    asked = {"version": "1", "commands": COMMANDS, "pip": [str(wheel(folder))]}
    await fetched(host, "hello", config(json.dumps(asked)))
    assert (folder / "tools" / "hello" / "python" / "hello.py").read_text() == "print('hi')"
    assert not kept.exists()
