"""The app in process: a credential stored, a file up and down, a webhook through the mount."""

from pathlib import Path
from uuid import UUID

import httpx
import pytest
from pydantic import HttpUrl

from tests.conftest import Connection, Shop
from tests.world.fakes import USER, Outcomes, Scripted, Transaction, graph_over, host_for, signed_in
from tests.world.protocols.webhook.test_receive import BODY, listen, signed
from vasishta.agent.http.server import app, application, refused, run_code
from vasishta.agent.providers.langchain.pointers import Pointers
from vasishta.agent.providers.langchain.tools import pauses
from vasishta.host import Host
from vasishta.pointers import short, shown
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.ingress.event import Event
from vasishta.world.ingress.outcome import Notify
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.security.auth import Auth
from vasishta.world.security.credential import Credential
from vasishta.world.security.encryption import Encryption
from vasishta.world.services.service import Service


@pytest.fixture
def host(shop: Shop, encryption: Encryption, folder: Path) -> Host:
    return host_for(shop.app, encryption, Outcomes(), files=folder)


@pytest.fixture
async def client(host: Host, connection: Connection) -> httpx.AsyncClient:
    connections = Transaction(connection).connections
    kept = [pauses(), Pointers(host.config.window_tokens)]
    graph = graph_over(host, connections, Scripted(replies=[]), kept)
    app = application(host, connections, graph)
    return await signed_in(app)


async def test_a_credential_is_stored_sealed_for_the_one_user(
    client: httpx.AsyncClient, host: Host, connection: Connection, service_id: UUID
) -> None:
    answer = await client.put("/credentials/shop", json={"value": "ghp_new"})
    assert answer.status_code == 200
    assert answer.json()["service"] == "shop"
    auth = await Auth.for_service(connection, service_id, "api")
    kept = await Credential.get(
        connection, auth.id, USER, Refused(Refusal.CREDENTIAL_MISSING, "none")
    )
    assert kept.reveal(host.encryption).get_secret_value() == "ghp_new"
    assert "ghp_new" not in answer.text
    missing = await client.put("/credentials/nothing", json={"value": "x"})
    assert (missing.status_code, missing.json()["refusal"]) == (404, "unknown_service")


async def test_the_search_and_a_document_answer_over_http(
    client: httpx.AsyncClient, connection: Connection, service_id: UUID
) -> None:
    assert (await client.get("/search?q=x&limit=50")).status_code == 422
    assert (await client.get("/search?q=&limit=5")).status_code == 422
    refused = await client.get("/search?q=list&services=shop,nothing")
    assert (refused.status_code, refused.json()["refusal"]) == (404, "unknown_service")
    missing = await client.get("/documents/000000000000")
    assert (missing.status_code, missing.json()["refusal"]) == (422, "malformed_call")
    cursor = await connection.execute(
        "SELECT id FROM world.documents WHERE service_id = %s", (service_id,)
    )
    row = await cursor.fetchone()
    assert row is not None
    read = (await client.get(f"/documents/{short(row['id'])}")).json()
    assert (read["id"], read["service"], read["key"]) == (
        shown("document", row["id"]),
        "shop",
        "GET /x",
    )
    assert "who am i" in read["searchable"]


async def test_the_settings_tell_the_config_with_every_secret_masked(
    client: httpx.AsyncClient, host: Host
) -> None:
    answer = await client.get("/settings")
    shown = answer.json()
    assert host.config.model_key is not None
    key = host.config.model_key.get_secret_value()
    assert shown["model"] == host.config.model
    assert "openrouter:deepseek/deepseek-v4.1-flash-1017" in shown["models"]
    assert shown["model_key"] == (f"…{key[-4:]}" if len(key) > 4 else "…")
    user, _, rest = shown["dsn"].removeprefix("postgresql://").partition("@")
    assert ":" not in user
    assert rest.startswith("localhost")
    assert host.config.master_key.get_secret_value() not in answer.text
    assert shown["master_key"] is True
    assert (shown["sandbox"], shown["port"]) == (host.config.sandbox.name, host.config.port)
    assert shown["model_timeout_s"] == host.config.model_timeout_s == 300


async def test_a_file_goes_up_by_name_and_comes_down_by_its_path(
    client: httpx.AsyncClient,
) -> None:
    up = await client.post(
        "/files?name=rows.csv", content=b"a,b\n", headers={"content-type": "text/csv"}
    )
    assert up.status_code == 200
    kept = up.json()
    assert (kept["name"], kept["content_type"], kept["bytes"]) == ("rows.csv", "text/csv", 4)
    assert kept["path"].startswith("/files/")
    assert kept["path"].endswith(".csv")
    down = await client.get(kept["path"])
    assert (down.status_code, down.content) == (200, b"a,b\n")
    assert [one["path"] for one in (await client.get("/files")).json()] == [kept["path"]]
    nothing = await client.get("/files/nothing")
    assert (nothing.status_code, nothing.json()["refusal"]) == (422, "malformed_call")


async def test_a_signed_event_through_the_mount_becomes_a_notification_the_user_reads(
    client: httpx.AsyncClient, host: Host, connection: Connection, shop: Shop, service_id: UUID
) -> None:
    del service_id
    registered = await listen(host, connection, shop, Notify(message="new issue"))
    headers = signed(registered.secret, BODY, "issues", "d1")
    taken = await client.post(f"/webhooks/{registered.token}", content=BODY, headers=headers)
    assert (taken.status_code, taken.json()) == (202, {"status": "accepted"})
    unread = (await client.get("/notifications")).json()
    assert [n["message"] for n in unread] == ["new issue"]
    assert unread[0]["received_at"] is not None
    read = await client.post(f"/notifications/{unread[0]['id']}/read")
    assert read.json()["read_at"] is not None
    assert read.json()["received_at"] == unread[0]["received_at"]
    assert (await client.get("/notifications")).json() == []
    refused = await client.post("/webhooks/nobody", content=BODY, headers=headers)
    assert (refused.status_code, refused.json()) == (400, {"status": "refused"})
    gone = await client.post(f"/notifications/{unread[0]['id']}/read")
    assert gone.status_code == 200
    unknown = await client.post(f"/notifications/{UUID(int=1)}/read")
    assert (unknown.status_code, unknown.json()["refusal"]) == (422, "malformed_call")


async def test_an_action_s_code_reads_the_event_from_its_environment(
    host: Host, connection: Connection, shop: Shop, service_id: UUID
) -> None:
    del service_id
    registered = await listen(host, connection, shop, Notify(message="m"))
    event = await Event.write(connection, registered.row.id, "issues", {"n": 5}, "d2")
    assert event is not None
    code = (
        "import json, os\n"
        "event = json.loads(os.environ['EVENT'])\n"
        "print(event['type'], event['payload']['n'])"
    )
    assert await run_code(host.config, code, event) == "issues 5\n"


async def test_the_list_is_searched_by_name_and_cut_by_offset(
    client: httpx.AsyncClient, service_id: UUID
) -> None:
    del service_id
    assert (await client.get("/services?q=SHO")).json()["count"] == 1
    assert (await client.get("/services?q=nothing")).json() == {
        "count": 0,
        "total": 0,
        "offset": 0,
        "services": [],
    }
    past = (await client.get("/services?offset=1&limit=5")).json()
    assert (past["count"], past["total"], past["offset"]) == (0, 1, 1)


async def test_a_service_proven_as_another_shares_its_credential(
    client: httpx.AsyncClient, connection: Connection, service_id: UUID
) -> None:
    del service_id
    config = RestConfig(url=HttpUrl("http://localhost"), version="1", hash="h")
    await Service.install(connection, "store", config, None)
    assert (await client.get("/services/store")).json()["credential"] == "missing"
    proven = await client.put("/services/store/auth/api", json={"service": "shop"})
    assert (proven.status_code, proven.json()["config"]["type"]) == (200, "key")
    one = (await client.get("/services/store")).json()
    assert (one["auth"], one["credential"]) == ("key", "held")
    assert [h["service"] for h in (await client.get("/credentials")).json()] == ["shop", "store"]
    assert (await client.delete("/services/shop")).status_code == 200
    assert (await client.get("/services/store")).json()["credential"] == "held"


async def test_the_user_says_how_a_service_is_proven(
    client: httpx.AsyncClient, service_id: UUID
) -> None:
    del service_id
    key = {"type": "key", "place": "header", "name": "X-Api-Key", "allowed_hosts": []}
    proven = await client.put("/services/shop/auth/api", json=key)
    assert proven.status_code == 200
    assert proven.json()["config"]["allowed_hosts"] == ["localhost"]
    assert (await client.get("/credentials")).json() == [
        {"service": "shop", "type": "key", "expires_at": None}
    ]
    oauth = {
        "type": "oauth",
        "grant": "authorization_code",
        "token_url": "https://id.example.test/token",
        "authorize_url": "https://id.example.test/authorize",
        "allowed_hosts": ["api.example.test"],
    }
    assert (await client.put("/services/shop/auth/api", json=oauth)).status_code == 200
    one = (await client.get("/services/shop")).json()
    assert (one["auth"], one["registered"], one["credential"]) == ("oauth", False, "missing")
    assert (await client.get("/credentials")).json() == []
    assert (
        await client.put("/services/shop/auth/api", json={"type": "public", "allowed_hosts": []})
    ).status_code == 200
    assert (await client.get("/services/shop")).json()["auth"] == "public"
    hmac = {
        "type": "hmac_sha256",
        "header": "X-Sig",
        "prefix": "",
        "type_header": "X-Event",
        "id_header": "X-Id",
    }
    assert (await client.put("/services/shop/auth/api", json=hmac)).status_code == 422
    assert (
        await client.put("/services/shop/auth/api", json={"type": "nothing"})
    ).status_code == 422
    assert (await client.put("/services/nothing/auth/api", json=key)).status_code == 404


async def test_the_pages_list_get_and_remove_what_the_user_has(
    client: httpx.AsyncClient, host: Host, connection: Connection, shop: Shop, service_id: UUID
) -> None:
    del service_id
    listed = (await client.get("/services")).json()
    assert (listed["count"], listed["total"], listed["offset"]) == (1, 1, 0)
    rows = listed["services"]
    assert [(s["name"], s["config"]["tool"], s["auth"], s["credential"]) for s in rows] == [
        ("shop", "rest", "key", "held")
    ]
    assert "spec" not in rows[0]
    one = (await client.get("/services/shop")).json()
    assert (one["name"], one["registered"], one["credential"]) == ("shop", True, "held")
    assert (await client.get("/services/shop/auth/api")).json()["config"]["type"] == "key"
    assert (await client.get("/services/shop/auth/websocket")).status_code == 404
    held = (await client.get("/credentials")).json()
    assert [(h["service"], h["type"], h["expires_at"]) for h in held] == [("shop", "key", None)]
    registered = await listen(host, connection, shop, Notify(message="new issue"))
    headers = signed(registered.secret, BODY, "issues", "d3")
    await client.post(f"/webhooks/{registered.token}", content=BODY, headers=headers)
    hooks = (await client.get("/webhooks")).json()
    assert [(h["label"], h["state"]) for h in hooks] == [("issues", "live")]
    assert "secret" not in hooks[0]
    events = (await client.get(f"/webhooks/{hooks[0]['id']}/events")).json()
    assert [(e["type"], e["state"]) for e in events] == [("issues", "done")]
    stopped = (await client.post(f"/webhooks/{hooks[0]['id']}/stop")).json()
    assert stopped["state"] == "stopped"
    again = await client.post(f"/webhooks/{registered.token}", content=BODY, headers=headers)
    assert again.status_code == 400
    assert (await client.post(f"/webhooks/{UUID(int=9)}/stop")).status_code == 422
    assert (await client.post("/webhooks/nothing/stop")).status_code == 422
    told = (await client.get("/notifications/all")).json()
    assert [n["message"] for n in told] == ["new issue"]
    assert (await client.delete("/credentials/shop")).json() == {"removed": "shop"}
    assert (await client.get("/credentials")).json() == []
    assert (await client.delete("/services/shop")).json() == {"removed": "shop"}
    assert (await client.get("/services")).json()["services"] == []
    assert (await client.delete("/services/shop")).status_code == 404


def test_the_served_app_answers_refusals_from_its_making() -> None:
    """The lifespan fits the routes after the error middleware is built; the handler cannot wait."""
    assert app().exception_handlers[Refused] is refused
