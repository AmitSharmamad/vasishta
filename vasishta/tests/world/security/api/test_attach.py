"""Each scheme turns a secret into exactly the headers or query the vendor expects."""

from datetime import UTC, datetime
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from pydantic import HttpUrl, SecretStr

from tests.world.fakes import unheard
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.security.api.basic import Basic
from vasishta.world.security.api.calling import Request
from vasishta.world.security.api.connection import Connection
from vasishta.world.security.api.key import Key
from vasishta.world.security.api.oauth import OAuth, granted
from vasishta.world.security.api.saml import Saml
from vasishta.world.security.encryption import Encryption

SECRET = SecretStr("ghp_abc")
CALL = Request(method="GET", url="https://api.example.test/")
NOW = datetime(2026, 1, 1, tzinfo=UTC)


def test_key_in_a_header_with_a_prefix() -> None:
    key = Key(allowed_hosts=[], place="header", name="Authorization", prefix="token")
    assert key.attach(SECRET, CALL, NOW).headers == {"Authorization": "token ghp_abc"}


def test_key_in_a_header_without_a_prefix() -> None:
    key = Key(allowed_hosts=[], place="header", name="X-Api-Key")
    assert key.attach(SECRET, CALL, NOW).headers == {"X-Api-Key": "ghp_abc"}


def test_key_in_the_query() -> None:
    key = Key(allowed_hosts=[], place="query", name="api_key")
    attachment = key.attach(SECRET, CALL, NOW)
    assert attachment.query == {"api_key": "ghp_abc"}
    assert attachment.headers == {}


def test_basic_encodes_user_and_password() -> None:
    attachment = Basic(allowed_hosts=[]).attach(SecretStr("amit:hunter2"), CALL, NOW)
    assert attachment.headers == {"Authorization": "Basic YW1pdDpodW50ZXIy"}


def test_basic_refuses_a_secret_without_a_colon() -> None:
    with pytest.raises(Refused) as refused:
        Basic(allowed_hosts=[]).attach(SecretStr("hunter2"), CALL, NOW)
    assert refused.value.refusal is Refusal.CREDENTIAL_MISSING


def test_oauth_is_a_bearer_by_default() -> None:
    oauth = OAuth(
        allowed_hosts=[],
        grant="client_credentials",
        token_url=HttpUrl("https://id.example.test/token"),
        client_id="app",
    )
    assert oauth.attach(SECRET, CALL, NOW).headers == {"Authorization": "Bearer ghp_abc"}


def test_a_sign_in_keeps_the_vendors_own_parameters_and_ours_win(encryption: Encryption) -> None:
    oauth = OAuth(
        allowed_hosts=[],
        grant="authorization_code",
        token_url=HttpUrl("https://id.example.test/token"),
        authorize_url=HttpUrl("https://id.example.test/auth?access_type=offline&state=theirs"),
    ).with_app(encryption, "app", SecretStr("shh"))
    where = urlsplit(oauth.begin(encryption, "ours", "verifier", "https://me.example.test/back"))
    query = parse_qs(where.query)
    assert (where.netloc, where.path) == ("id.example.test", "/auth")
    assert (query["access_type"], query["state"]) == (["offline"], ["ours"])


def test_saml_rides_the_exchanged_token_as_a_bearer() -> None:
    saml = Saml(
        allowed_hosts=[],
        token_url=HttpUrl("https://api.example.test/token"),
        issuer="https://idp.example.test",
        certificate="-----BEGIN CERTIFICATE-----",
        audience="api.example.test",
        entity_id="vasishta",
    )
    assert saml.attach(SECRET, CALL, NOW).headers == {"Authorization": "Bearer ghp_abc"}


def test_a_connection_string_goes_on_no_request() -> None:
    with pytest.raises(Refused, match="does not go on a request"):
        Connection(allowed_hosts=[]).attach(SECRET, CALL, NOW)


@pytest.mark.parametrize("answer", [[], {"access_token": 5}, {"error": "no"}])
def test_an_answer_with_no_token_in_it_is_rejected(answer: object) -> None:
    with pytest.raises(Refused) as refused:
        granted(answer, NOW)
    assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED


async def test_a_token_is_not_renewed_without_a_refresh_token_or_an_endpoint(
    encryption: Encryption,
) -> None:
    oauth = OAuth(
        allowed_hosts=[],
        grant="authorization_code",
        token_url=HttpUrl("https://id.example.test/token"),
    ).with_app(encryption, "app-1", SecretStr("shh"))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=unheard)) as http:
        assert await oauth.renew(http, encryption, None) is None
        with pytest.raises(Refused) as refused:
            await oauth.renew(http, encryption, SecretStr("ref1"))
    assert refused.value.refusal is Refusal.UNREACHABLE
