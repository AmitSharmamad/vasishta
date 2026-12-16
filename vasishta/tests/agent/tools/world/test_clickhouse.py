"""The ClickHouse tool before anything is sent: each call is a change, and what refuses."""

import pytest

from tests.conftest import Connection
from tests.world.fakes import USER, Embedder, host_for
from vasishta.agent.tools.world.clickhouse import TRAITS, clickhouse
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.databases.clickhouse.call import ClickhouseCall
from vasishta.world.security.encryption import Encryption


@pytest.fixture
def host(encryption: Encryption) -> Host:
    return host_for(Embedder().app, encryption)


def call(service: str) -> ClickhouseCall:
    return ClickhouseCall(service=service, statement="SELECT 1")


def test_every_call_counts_as_a_change() -> None:
    assert not TRAITS.reads(call("shop"))


async def test_a_service_not_installed_refuses(host: Host, connection: Connection) -> None:
    with pytest.raises(Refused) as refused:
        await clickhouse(host, connection, USER, call("nothing"))
    assert refused.value.refusal is Refusal.UNKNOWN_SERVICE


@pytest.mark.usefixtures("service_id")
async def test_a_service_of_another_tool_is_not_called(host: Host, connection: Connection) -> None:
    with pytest.raises(Refused) as refused:
        await clickhouse(host, connection, USER, call("shop"))
    assert refused.value.message == "shop is not a ClickHouse database"
