"""The edges: a body that is not JSON, no delivery id, a reply without the secret, a wrong key."""

import base64
import os
from uuid import UUID

import pytest
from pydantic import SecretStr

from tests.conftest import BY_API, Connection, Shop
from tests.world.fakes import USER, Outcomes, vector
from tests.world.protocols.webhook.test_receive import BODY, count, listen, post, signed
from vasishta.agent.tools.world.webhook import webhook
from vasishta.host import Host
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.ingress.event import Event
from vasishta.world.ingress.outcome import Notify, printed
from vasishta.world.protocols.webhook.call import WebhookCall
from vasishta.world.protocols.webhook.loop import loop
from vasishta.world.protocols.webhook.webhook import Registration, Webhook
from vasishta.world.security.auth import Auth
from vasishta.world.security.encryption import Encryption
from vasishta.world.security.webhook.handshake import NoHandshake
from vasishta.world.security.webhook.signing import Vendor
from vasishta.world.timer.timer import Timer, TimerConfig


@pytest.mark.parametrize(
    "stdout", ["", "{bad", '{"notify": 5}', '{"agent": "x"}', '{"done": true, "x": 1}']
)
def test_what_the_code_may_say_is_three_lines_and_no_other(stdout: str) -> None:
    with pytest.raises(Refused) as refused:
        printed(stdout)
    assert refused.value.refusal is Refusal.PAYLOAD_INVALID


async def test_a_body_that_is_not_json_is_refused_after_the_sender_is_proven(
    host: Host, connection: Connection, shop: Shop, service_id: UUID
) -> None:
    del service_id
    listening = await listen(host, connection, shop, Notify(message="m"))
    body = b"not json"
    wire = await post(
        host, connection, listening.token, signed(listening.secret, body, "issues", "d"), body
    )
    assert wire.status == 400
    assert await count(connection, "events") == 0


async def test_without_a_delivery_id_the_body_itself_tells_a_repeat_from_a_new_event(
    host: Host, connection: Connection, shop: Shop, service_id: UUID
) -> None:
    await Auth.write(
        connection, service_id, "webhook", BY_API.model_copy(update={"id_header": None})
    )
    listening = await listen(host, connection, shop, Notify(message="m"))
    other = b'{"action": "closed"}'
    for body in (BODY, BODY, other):
        await post(
            host, connection, listening.token, signed(listening.secret, body, "issues", "x"), body
        )
    assert await count(connection, "events") == 2


async def test_a_vendor_that_issues_the_secret_but_sends_none_refuses(
    host: Host, connection: Connection, service_id: UUID, outcomes: Outcomes
) -> None:
    del outcomes
    scheme = BY_API.model_copy(
        update={"issued_by": Vendor(reply_path="/nothing"), "handshake": NoHandshake()}
    )
    await Auth.write(connection, service_id, "webhook", scheme)
    call = WebhookCall(
        service="shop",
        label="l",
        outcome=Notify(message="m"),
        registration=Registration(method="POST", endpoint="/hooks"),
    )
    with pytest.raises(Refused) as refused:
        await webhook(host, connection, USER, call)
    assert refused.value.refusal is Refusal.NOT_LIVE


async def test_a_secret_sealed_under_another_key_does_not_open(
    host: Host, connection: Connection, shop: Shop, service_id: UUID
) -> None:
    del service_id
    listening = await listen(host, connection, shop, Notify(message="m"))
    other = Encryption.of(SecretStr(base64.urlsafe_b64encode(os.urandom(32)).decode()))
    with pytest.raises(Refused) as refused:
        listening.row.reveal(other)
    assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED


async def test_a_row_on_the_api_path_does_not_prove_an_event(
    connection: Connection, service_id: UUID
) -> None:
    api = await Auth.for_service(connection, service_id, "api")
    with pytest.raises(Refused) as refused:
        api.signing()
    assert refused.value.refusal is Refusal.MALFORMED_CALL


async def test_a_tick_has_no_webhook_and_a_label_nobody_gave_is_refused(
    host: Host, connection: Connection
) -> None:
    daily = TimerConfig(cron="0 9 * * *", outcome=Notify(message="m"))
    timer = await Timer.write(connection, USER, "standup", daily, vector("standup"))
    tick = await Event.tick(connection, timer.id, {"label": "standup", "at": "t"}, "t")
    assert tick is not None
    with pytest.raises(Refused, match="a timer's fire"):
        await loop(host, connection, tick)
    with pytest.raises(Refused, match="no webhook called issues"):
        await Webhook.by_label(connection, USER, "issues")
