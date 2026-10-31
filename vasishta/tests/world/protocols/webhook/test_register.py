"""Registering: the create call goes out with our address and secret placed; the row comes back."""

from uuid import UUID

import pytest
from pydantic_core import to_json

from tests.conftest import BY_API, Connection, Shop
from tests.world.fakes import Outcomes
from vasishta.agent.http.users import USER
from vasishta.agent.tools.world.webhook import webhook
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.webhook.call import WebhookCall
from vasishta.world.protocols.webhook.outcome import Notify
from vasishta.world.protocols.webhook.webhook import Registration, Webhook, hashed
from vasishta.world.security.auth import Auth
from vasishta.world.security.encryption import Encryption
from vasishta.world.security.webhook.handshake import NoHandshake
from vasishta.world.security.webhook.signing import User, Vendor
from vasishta.world.security.webhook.token import Token

REGISTRATION = Registration(
    method="POST",
    endpoint="/hooks",
    body={"events": ["issues"], "config": {"content_type": "json"}},
)
CALL = WebhookCall(
    service="shop",
    label="issues",
    outcome=Notify(message="new issue"),
    registration=REGISTRATION,
)


async def test_the_create_call_carries_our_address_and_secret_and_the_row_keeps_them(
    host: Host, connection: Connection, shop: Shop, encryption: Encryption, service_id: UUID
) -> None:
    del service_id
    with pytest.raises(Refused, match="no handshake from shop"):
        await webhook(host, connection, USER, CALL)
    row = await Webhook.by_label(connection, USER, CALL.label)
    assert row.state == "pending_handshake"
    assert row.config.vendor_id == "77"
    assert row.config.key_id == encryption.key_id
    sent = shop.seen[0]
    assert (sent["method"], sent["path"]) == ("POST", "/hooks")
    body = sent["body"]
    assert isinstance(body, dict)
    config = body["config"]
    assert isinstance(config, dict)
    assert body["events"] == ["issues"]
    assert config["content_type"] == "json"
    address = config["url"]
    assert isinstance(address, str)
    assert address.startswith(str(host.config.public_url).rstrip("/") + "/webhooks/")
    assert hashed(address.rsplit("/", 1)[-1]) == row.token_hash
    assert row.reveal(encryption).get_secret_value() == config["secret"]


async def test_a_secret_the_vendor_issues_is_read_from_its_reply(
    host: Host, connection: Connection, encryption: Encryption, service_id: UUID
) -> None:
    scheme = BY_API.model_copy(
        update={"issued_by": Vendor(reply_path="/secret"), "handshake": NoHandshake()}
    )
    await Auth.write(connection, service_id, "webhook", scheme)
    told = await webhook(host, connection, USER, CALL)
    assert told.state == "live"
    row = await Webhook.by_label(connection, USER, CALL.label)
    assert row.reveal(encryption).get_secret_value() == "whsec_from_vendor"


async def test_a_vendor_that_does_not_create_the_webhook_refuses_and_writes_nothing(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    del service_id
    failing = CALL.model_copy(
        update={"registration": REGISTRATION.model_copy(update={"endpoint": "/fail"})}
    )
    with pytest.raises(Refused) as refused:
        await webhook(host, connection, USER, failing)
    assert refused.value.refusal is Refusal.NOT_LIVE
    cursor = await connection.execute("SELECT count(*) AS n FROM world.webhooks")
    row = await cursor.fetchone()
    assert row is not None
    assert row["n"] == 0


async def test_a_registration_goes_only_where_the_row_takes_one(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    with pytest.raises(Refused, match="pass its create call"):
        await webhook(host, connection, USER, CALL.model_copy(update={"registration": None}))
    pasted = Token(header="X-Token", issued_by=User())
    await Auth.write(connection, service_id, "webhook", pasted)
    with pytest.raises(Refused, match="takes the address from the user"):
        await webhook(host, connection, USER, CALL)


async def test_a_webhook_the_user_sets_up_by_hand_has_no_secret_yet(
    host: Host, connection: Connection, encryption: Encryption, service_id: UUID
) -> None:
    await Auth.write(connection, service_id, "webhook", Token(header="X-Token", issued_by=User()))
    told = await webhook(host, connection, USER, CALL.model_copy(update={"registration": None}))
    assert told.state == "live"
    row = await Webhook.by_label(connection, USER, CALL.label)
    assert row.secret is None
    with pytest.raises(Refused) as refused:
        row.reveal(encryption)
    assert refused.value.refusal is Refusal.CREDENTIAL_MISSING


async def test_the_agent_is_told_the_row_and_never_its_secret(
    host: Host, connection: Connection, service_id: UUID
) -> None:
    await Auth.write(
        connection, service_id, "webhook", BY_API.model_copy(update={"handshake": NoHandshake()})
    )
    told = await webhook(host, connection, USER, CALL)
    assert (told.service, told.label, told.outcome) == ("shop", "issues", CALL.outcome.kind)
    assert told.state == "live"
    assert "secret" not in told.model_dump()
    assert isinstance(to_json(told).decode(), str)


async def test_a_service_not_proven_on_the_webhook_path_refuses(
    host: Host, connection: Connection, service_id: UUID, outcomes: Outcomes
) -> None:
    del outcomes
    await connection.execute("DELETE FROM world.auth WHERE kind = 'webhook'")
    with pytest.raises(Refused) as refused:
        await webhook(host, connection, USER, CALL)
    assert refused.value.refusal is Refusal.AUTH_MISSING
    assert service_id
