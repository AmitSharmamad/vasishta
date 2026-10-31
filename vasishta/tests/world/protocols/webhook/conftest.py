"""A host whose client reaches the shop, and the outcomes it was handed."""

import pytest

from tests.conftest import Shop
from tests.world.fakes import Outcomes, host_for
from vasishta.host import Host
from vasishta.world.security.encryption import Encryption


@pytest.fixture
def outcomes() -> Outcomes:
    return Outcomes()


@pytest.fixture
def host(shop: Shop, encryption: Encryption, outcomes: Outcomes) -> Host:
    return host_for(shop.app, encryption, outcomes)
