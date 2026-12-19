"""The sandbox against the real container compose keeps running: no network, capped, files back."""

import httpx
import pytest
from pydantic import ValidationError

from tests.conftest import Connection
from tests.world.fakes import USER, Outcomes, host_with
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
