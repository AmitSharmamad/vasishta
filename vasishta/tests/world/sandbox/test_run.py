"""The sandbox against the real container compose keeps running: no network, capped, files back."""

from pathlib import Path

import httpx
import pytest
from pydantic import ValidationError

from tests.conftest import Connection
from tests.world.fakes import Outcomes, host_with
from vasishta.agent.http.users import USER
from vasishta.agent.tools.world.bash import bash
from vasishta.agent.tools.world.python import python
from vasishta.host import Host
from vasishta.world.sandbox.run import BashCall, PythonCall
from vasishta.world.security.encryption import Encryption

TIME_CAP = 124


@pytest.fixture
def host(encryption: Encryption) -> Host:
    return host_with(httpx.AsyncClient(), encryption, Outcomes())


async def test_what_the_code_prints_comes_back_with_its_exit_code(
    connection: Connection, host: Host
) -> None:
    done = await python(
        host, connection, USER, PythonCall(code="import sys\nprint('hi')\nsys.exit(3)")
    )
    assert (done.exit_code, done.stdout, done.stderr, done.cut) == (3, "hi\n", "", False)
    assert done.files == []


async def test_a_file_it_was_given_is_readable_and_a_file_it_writes_comes_back(
    connection: Connection, host: Host
) -> None:
    given = host.config.files / "given.txt"
    given.write_text("forty-two")
    code = (
        "import os\n"
        "print(open('/files/given.txt').read())\n"
        "open(os.path.join(os.environ['OUT'], 'made.csv'), 'w').write('a,b\\n1,2\\n')\n"
    )
    done = await python(host, connection, USER, PythonCall(code=code))
    given.unlink()
    assert (done.exit_code, done.stdout) == (0, "forty-two\n")
    (made,) = done.files
    assert (made.name, made.content_type, made.bytes) == ("made.csv", "text/csv", 8)
    assert made.path.startswith("/files/")
    assert made.path.endswith(".csv")
    kept = host.config.files / Path(made.path).name
    assert kept.read_bytes() == b"a,b\n1,2\n"
    kept.unlink()
    assert not any(host.config.out.iterdir())


async def test_the_sandbox_has_no_network_and_cannot_write_what_it_was_given(
    connection: Connection, host: Host
) -> None:
    code = (
        "import socket\n"
        "try:\n"
        "    socket.create_connection(('1.1.1.1', 53), timeout=2)\n"
        "except OSError as error:\n"
        "    print('no network:', type(error).__name__)\n"
        "try:\n"
        "    open('/files/x', 'w')\n"
        "except OSError as error:\n"
        "    print('read only:', type(error).__name__)\n"
    )
    done = await python(host, connection, USER, PythonCall(code=code))
    assert done.exit_code == 0
    assert done.stdout.startswith("no network: ")
    assert "read only: " in done.stdout


async def test_a_run_past_the_time_cap_is_killed_and_says_so(
    connection: Connection,
    encryption: Encryption,
) -> None:
    host = host_with(httpx.AsyncClient(), encryption, Outcomes())
    quick = host.config.sandbox.model_copy(update={"timeout_s": 1})
    host = host_with(httpx.AsyncClient(), encryption, Outcomes(), sandbox=quick)
    done = await python(host, connection, USER, PythonCall(code="import time\ntime.sleep(10)"))
    assert done.exit_code == TIME_CAP


async def test_long_output_is_cut_at_the_cap(
    connection: Connection, encryption: Encryption
) -> None:
    host = host_with(httpx.AsyncClient(), encryption, Outcomes())
    small = host.config.sandbox.model_copy(update={"output_chars": 10})
    host = host_with(httpx.AsyncClient(), encryption, Outcomes(), sandbox=small)
    done = await python(host, connection, USER, PythonCall(code="print('x' * 100)"))
    assert (done.stdout, done.cut) == ("x" * 10, True)


async def test_a_container_that_is_not_running_answers_on_stderr(
    connection: Connection,
    encryption: Encryption,
) -> None:
    host = host_with(httpx.AsyncClient(), encryption, Outcomes())
    gone = host.config.sandbox.model_copy(update={"name": "nothing-here"})
    host = host_with(httpx.AsyncClient(), encryption, Outcomes(), sandbox=gone)
    done = await python(host, connection, USER, PythonCall(code="print(1)"))
    assert done.exit_code != 0
    assert "nothing-here" in done.stderr


def test_empty_code_is_malformed() -> None:
    with pytest.raises(ValidationError):
        PythonCall(code="")


async def test_the_shell_lists_inspects_and_writes_with_the_tools_the_image_carries(
    connection: Connection,
    host: Host,
) -> None:
    given = host.config.files / "rows.json"
    given.write_text('[{"a": 1}, {"a": 2}]')
    script = (
        "ls /files\n"
        "jq -c 'map(.a)' /files/rows.json\n"
        "file -b --mime-type /files/rows.json\n"
        "printf 'x,y\\n1,2\\n' > \"$OUT/pairs.csv\"\n"
        'wc -l < "$OUT/pairs.csv"\n'
    )
    done = await bash(host, connection, USER, BashCall(script=script))
    given.unlink()
    assert (done.exit_code, done.stderr) == (0, "")
    assert done.stdout.splitlines() == ["rows.json", "[1,2]", "application/json", "2"]
    (made,) = done.files
    assert (made.name, made.bytes) == ("pairs.csv", 8)
    (host.config.files / Path(made.path).name).unlink()


async def test_the_shell_s_exit_code_and_its_time_cap_are_the_run_s(
    connection: Connection,
    encryption: Encryption,
) -> None:
    host = host_with(httpx.AsyncClient(), encryption, Outcomes())
    failed = await bash(host, connection, USER, BashCall(script="echo oops >&2; exit 7"))
    assert (failed.exit_code, failed.stderr) == (7, "oops\n")
    quick = host.config.sandbox.model_copy(update={"timeout_s": 1})
    host = host_with(httpx.AsyncClient(), encryption, Outcomes(), sandbox=quick)
    assert (await bash(host, connection, USER, BashCall(script="sleep 10"))).exit_code == TIME_CAP


def test_an_empty_script_is_malformed() -> None:
    with pytest.raises(ValidationError):
        BashCall(script="")
