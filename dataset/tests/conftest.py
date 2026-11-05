"""The harness on the path, and the mocks reachable as the agent reaches them."""

import sys
from pathlib import Path

import httpx
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from harness.mocks import Mocks  # noqa: E402


@pytest.fixture
def mocks() -> Mocks:
    return Mocks()


@pytest.fixture
def client(mocks: Mocks) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=mocks.app), base_url="http://127.0.0.1")
