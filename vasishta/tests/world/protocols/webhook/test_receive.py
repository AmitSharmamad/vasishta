"""Receiving through the endpoint: proven, answered, written once, and carried to its outcome."""

import hashlib
import hmac
import json
from collections.abc import Mapping
from dataclasses import dataclass, field
from uuid import UUID

import httpx
import pytest

from tests.conftest import BY_API, Connection, Shop
from tests.world.fakes import Outcomes, host_with
from vasishta.agent.http.users import USER
from vasishta.agent.tools.world.webhook import webhook
from vasishta.host import Host
from vasishta.world.core.refusals import Refused
from vasishta.world.protocols.webhook.call import WebhookCall
from vasishta.world.protocols.webhook.endpoint import Message, Scope, endpoint
from vasishta.world.protocols.webhook.outcome import Action, Notify, Outcome
from vasishta.world.protocols.webhook.webhook import Registration, Webhook
from vasishta.world.security.auth import Auth
from vasishta.world.security.encryption import Encryption
from vasishta.world.security.webhook.handshake import Echo

BODY = b'{"action": "opened", "issue": {"number": 5}}'


@dataclass
class Request:
    """One request on the way in, in two chunks, and what was sent back."""

    body: bytes
    sent: list[Mapping[str, object]] = field(default_factory=list)

    async def inbound(self) -> Message:
        head, self.body = self.body[:3], self.body[3:]
        return {"type": "http.request", "body": head, "more_body": bool(self.body)}

    async def send(self, message: Mapping[str, object]) -> None:
        self.sent.append(message)

    @property
    def status(self) -> object:
        return self.sent[0]["status"]

    @property
    def answer(self) -> object:
        payload = self.sent[1]["body"]
        assert isinstance(payload, bytes)
        return json.loads(payload)


@dataclass
class Registered:
    """A registered webhook, its address's token, and the secret the vendor was given."""

    row: Webhook
    token: str
    secret: str


def signed(secret: str, body: bytes, kind: str, delivery: str) -> dict[str, str]:
    mac = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return {"X-Signature": f"sha256={mac}", "X-Event": kind, "X-Delivery": delivery}


async def post(
    host: Host, connection: Connection, token: str, headers: dict[str, str], body: bytes
) -> Request:
    request = Request(body)
    scope: Scope = {
        "method": "POST",
        "path": f"/webhooks/{token}",
        "headers": [(name.encode(), value.encode()) for name, value in headers.items()],
    }
    await endpoint(host, connection, scope, request.inbound, request.send)
    return request


async def listen(host: Host, connection: Connection, shop: Shop, outcome: Outcome) -> Registered:
    call = WebhookCall(
        service="shop",
        label="issues",
        outcome=outcome,
        registration=Registration(method="POST", endpoint="/hooks", body={"config": {}}),
    )
    # No vendor pings back in a test, so the call refuses and the row stays pending.
    with pytest.raises(Refused, match="no handshake"):
        await webhook(host, connection, USER, call)
    row = await Webhook.by_label(connection, USER, call.label)
    body = shop.seen[-1]["body"]
    assert isinstance(body, dict)
    config = body["config"]
    assert isinstance(config, dict)
    return Registered(row, str(config["url"]).rsplit("/", 1)[-1], str(config["secret"]))


@pytest.fixture
async def listening(host: Host, connection: Connection, shop: Shop, service_id: UUID) -> Registered:
    del service_id
    return await listen(host, connection, shop, Notify(message="new issue"))


async def count(connection: Connection, table: str) -> int:
    cursor = await connection.execute(f"SELECT count(*) AS n FROM world.{table}")
    row = await cursor.fetchone()
    assert row is not None
    return int(row["n"])


async def test_the_vendors_test_event_proves_the_address_and_is_not_an_event(
    host: Host, connection: Connection, listening: Registered
) -> None:
    headers = signed(listening.secret, b"{}", "ping", "d0")
    request = await post(host, connection, listening.token, headers, b"{}")
    assert (request.status, request.answer) == (202, {"status": "accepted"})
    assert (await Webhook.get(connection, listening.row.id)).state == "live"
    assert await count(connection, "events") == 0


async def test_a_signed_event_is_written_once_and_the_user_is_told(
    host: Host, connection: Connection, listening: Registered
) -> None:
    headers = signed(listening.secret, BODY, "issues", "d1")
    first = await post(host, connection, listening.token, headers, BODY)
    again = await post(host, connection, listening.token, headers, BODY)
    assert (first.status, again.status) == (202, 202)
    assert await count(connection, "events") == 1
    cursor = await connection.execute("SELECT type, state, payload, dedupe_key FROM world.events")
    event = await cursor.fetchone()
    assert event is not None
    assert (event["type"], event["state"], event["dedupe_key"]) == ("issues", "done", "d1")
    assert event["payload"] == json.loads(BODY)
    cursor = await connection.execute("SELECT message FROM world.notifications")
    told = await cursor.fetchone()
    assert told is not None
    assert told["message"] == "new issue"
    assert (await Webhook.get(connection, listening.row.id)).state == "live"


@pytest.mark.parametrize(
    "case",
    [("wrong", BODY, None), ("right", b"[1, 2]", None), ("right", BODY, "nobody")],
)
async def test_what_is_not_proven_or_not_an_object_or_for_nobody_is_refused(
    host: Host, connection: Connection, listening: Registered, case: tuple[str, bytes, str | None]
) -> None:
    key, body, token = case
    signer = listening.secret if key == "right" else key
    headers = signed(signer, body, "issues", "d2")
    request = await post(host, connection, token or listening.token, headers, body)
    assert (request.status, request.answer) == (400, {"status": "refused"})
    assert await count(connection, "events") == 0


async def test_a_body_over_the_limit_and_a_method_other_than_post_are_refused(
    shop: Shop, connection: Connection, encryption: Encryption, listening: Registered
) -> None:
    client = httpx.AsyncClient(transport=httpx.ASGITransport(app=shop.app))
    host = host_with(client, encryption, Outcomes(), event_bytes=8)
    headers = signed(listening.secret, BODY, "issues", "d3")
    request = await post(host, connection, listening.token, headers, BODY)
    assert request.status == 413
    request = Request(b"")
    scope: Scope = {"method": "GET", "path": f"/webhooks/{listening.token}", "headers": []}
    await endpoint(host, connection, scope, request.inbound, request.send)
    assert request.status == 405


async def test_an_echo_handshake_is_answered_with_its_challenge(
    host: Host, connection: Connection, shop: Shop, service_id: UUID
) -> None:
    echo = Echo(match="url_verification", challenge_path="/challenge", reply_field="challenge")
    await Auth.write(
        connection, service_id, "webhook", BY_API.model_copy(update={"handshake": echo})
    )
    listening = await listen(host, connection, shop, Notify(message="m"))
    body = b'{"challenge": "abc"}'
    headers = signed(listening.secret, body, "url_verification", "d4")
    request = await post(host, connection, listening.token, headers, body)
    assert (request.status, request.answer) == (200, {"challenge": "abc"})
    assert await count(connection, "events") == 0


@pytest.mark.parametrize(
    "case",
    [
        ('{"done": true}', "done", 0),
        ('{"notify": "opened #5"}', "done", 1),
        ("not json", "failed", 0),
        ('{"other": 1}', "failed", 0),
    ],
)
@pytest.mark.usefixtures("service_id")
async def test_the_code_s_last_line_says_what_follows(
    host: Host,
    connection: Connection,
    shop: Shop,
    outcomes: Outcomes,
    case: tuple[str, str, int],
) -> None:
    outcomes.stdout, state, told = case
    listening = await listen(host, connection, shop, Action(code="print(event)", mode="auto"))
    headers = signed(listening.secret, BODY, "issues", "d5")
    await post(host, connection, listening.token, headers, BODY)
    assert [code for code, _ in outcomes.runs] == ["print(event)"]
    cursor = await connection.execute("SELECT state, error FROM world.events")
    event = await cursor.fetchone()
    assert event is not None
    assert event["state"] == state
    assert (event["error"] is None) == (state == "done")
    assert await count(connection, "notifications") == told
