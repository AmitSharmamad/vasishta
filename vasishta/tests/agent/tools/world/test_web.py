"""The web tool is REST to the pinned engine, credential attached; a pin sends nothing."""

from pathlib import Path
from uuid import UUID

import psycopg
import pytest
from psycopg.rows import DictRow

from tests.agent.tools.world.test_rest import Vendor, with_credential
from tests.world.fakes import host_for
from vasishta.agent.tools.world.web import pins, reads, web
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.protocols.rest.result import Response
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.service import Service
from vasishta.world.web.call import WebCall

Connection = psycopg.AsyncConnection[DictRow]


@pytest.fixture
def vendor() -> Vendor:
    return Vendor()


@pytest.fixture
def host(vendor: Vendor, encryption: Encryption, folder: Path) -> Host:
    return host_for(vendor.app, encryption, files=folder)


@pytest.fixture
async def user(connection: Connection, encryption: Encryption) -> UUID:
    """The vendor installed over REST with the user's key, but not yet pinned."""
    return await with_credential(connection, encryption, "ghp_abc")


async def test_a_call_goes_through_the_engine_with_the_credential(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    await web(host, connection, user, WebCall(pin=True, service="vendor"))
    call = WebCall(method="GET", endpoint="/private", query_params={"query": "stripe"})
    response = await web(host, connection, user, call)
    assert isinstance(response, Response)
    assert response.status == 200
    assert vendor.calls[0].path == "/private"
    assert vendor.calls[0].query == {"query": ["stripe"]}
    assert vendor.calls[0].headers["authorization"] == "token ghp_abc"
    assert "ghp_abc" not in response.model_dump_json()


async def test_nothing_pinned_refuses_and_sends_nothing(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    with pytest.raises(Refused) as refused:
        await web(host, connection, user, WebCall(method="GET", endpoint="/private"))
    assert refused.value.refusal is Refusal.NOT_LIVE
    assert vendor.calls == []


async def test_a_pin_answers_the_row_and_sends_nothing(
    host: Host, connection: Connection, user: UUID, vendor: Vendor
) -> None:
    pinned = await web(host, connection, user, WebCall(pin=True, service="vendor"))
    assert isinstance(pinned, Service)
    assert isinstance(pinned.config, RestConfig)
    assert (pinned.tool, pinned.config.engine) == ("rest", True)
    assert vendor.calls == []


def test_what_the_gate_reads() -> None:
    assert reads(WebCall(method="GET", endpoint="/"))
    assert reads(WebCall(method="POST", endpoint="/"))
    assert not reads(WebCall(pin=True, service="vendor"))
    assert pins(WebCall(pin=True, service="vendor"))
    assert not pins(WebCall(method="GET", endpoint="/"))
