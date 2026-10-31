"""A credential rides https, or http to this machine, and only to a host the service allows."""

import pytest

from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.api.calling import check_url

HOSTS = ["api.github.com", "localhost"]


def test_https_to_an_allowed_host_passes() -> None:
    check_url("https://api.github.com/repos", HOSTS)


def test_http_to_this_machine_passes() -> None:
    check_url("http://localhost:8765/token", HOSTS)


@pytest.mark.parametrize(
    "url",
    [
        "http://api.github.com/repos",
        "https://evil.example.test/repos",
        "https://api.github.com.evil.example.test/",
        "ftp://api.github.com/",
    ],
)
def test_everything_else_is_refused(url: str) -> None:
    with pytest.raises(Refused) as refused:
        check_url(url, HOSTS)
    assert refused.value.refusal is Refusal.HOST_NOT_ALLOWED
