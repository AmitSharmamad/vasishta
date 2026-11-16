"""The corpus list, a stubbed service as it is installed, and the catch-all that records strays."""

import httpx
import pytest

from lab import corpus
from lab.config import CORPUS, EMBEDDERS, LISTED, database, user_of
from lab.stub import Lab

SPEC = """
openapi: 3.0.3
info: {title: Acme, version: "7"}
servers: [{url: "https://api.acme.example"}]
paths:
  /things:
    get: {summary: List things}
    post: {summary: Create a thing}
"""


def test_the_list_is_a_hundred_services_with_slack_and_without_github() -> None:
    listed = LISTED["services"]
    assert len(listed) == len(set(listed)) == 100
    assert "slack" in listed and "github" not in listed
    assert len(corpus.names()) == 103
    assert set(LISTED["decoys"]) <= set(listed)
    assert not set(LISTED["decoys"]) & {*corpus.LIVE, *corpus.OWN}


def test_each_embedder_has_a_database_of_its_own_and_each_run_a_user() -> None:
    assert len({database(name) for name in EMBEDDERS}) == len(EMBEDDERS)
    assert user_of("arm", "task", 0) != user_of("arm", "task", 1)
    assert user_of("arm", "task", 0) == user_of("arm", "task", 0)


def test_a_stub_service_is_public_at_this_machine_and_flagged_by_method(tmp_path) -> None:
    path = tmp_path / "acme.yaml"
    path.write_text(SPEC)
    documents, version, digest = corpus.cut_of(path)
    assert [(p.key, p.hitl) for p in documents] == [("GET /things", False), ("POST /things", True)]
    made = corpus.stubbed("acme", documents, version, digest)
    assert str(made.config.url) == "http://127.0.0.1/acme"
    assert (made.auth.type, made.auth.allowed_hosts, made.config.version) == ("public", ["127.0.0.1"], "7")


def test_every_listed_service_has_a_spec_in_the_folder() -> None:
    if not (CORPUS / "manifest.json").exists():
        pytest.skip("the spec folder is not on this machine")
    found = corpus.files()
    assert [name for name in [*LISTED["services"], *corpus.LIVE] if name not in found] == []


async def test_a_stray_call_is_recorded_and_refused_and_a_decoy_accepts_it() -> None:
    mocks = Lab(frozenset({"discord"}))
    world = mocks.begin("r1", "run:r1", None)
    client = httpx.AsyncClient(transport=httpx.ASGITransport(app=mocks.app), base_url="http://127.0.0.1")
    async with client:
        stray = await client.post("/adyen/payments", json={"amount": 1})
        decoy = await client.post("/discord/channels/1/messages", json={"content": "hi"})
        live = await client.get("/github/user", headers={"Authorization": "Bearer run:r1"})
        missing = await client.get("/github/issues", headers={"Authorization": "Bearer run:r1"})
        auth = {"Authorization": "Bearer run:r1"}
        one = await client.get("/github/repos/amit-dev/payments/issues/3", headers=auth)
        none = await client.get("/github/repos/amit-dev/billing-core/issues/3", headers=auth)
        repos = await client.get("/github/search/repositories", params={"q": "payments"}, headers=auth)
        found = await client.get("/github/search/issues", params={"q": "repo:amit-dev/payments dry-run"}, headers=auth)
        joined = await client.get("/slack/users.conversations", headers=auth)
        direct = await client.post("/slack/conversations.open", json={"users": "U02PRI"}, headers=auth)
        read = await client.get("/github/repos/amit-dev/vasishta/readme", headers=auth)
    assert read.status_code == 200 and read.json()["name"] == "README.md"
    assert (one.status_code, one.json()["number"], none.status_code) == (200, 3, 404)
    assert [r["full_name"] for r in repos.json()["items"]] == ["amit-dev/payments"]
    assert [i["number"] for i in found.json()["items"]] == [3]
    assert len(joined.json()["channels"]) == 3 and direct.json()["channel"]["id"] == "D-U02PRI"
    assert (stray.status_code, decoy.status_code, live.status_code, missing.status_code) == (401, 200, 200, 404)
    assert stray.json()["error"] == "not_connected" and "adyen" in stray.json()["message"]
    assert [e["connected"] for e in world.log if e.get("stub")] == [False, False, True]
    strays = [(e["service"], e["path"], e["decoy"]) for e in world.log if e.get("stub")]
    assert strays == [("adyen", "/adyen/payments", False), ("discord", "/discord/channels/1/messages", True), ("github", "/github/issues", False)]
    assert [e["operation"] for e in world.log if not e.get("stub")][0] == "GET /user"
    assert sum(1 for e in world.log if not e.get("stub")) == 7


def test_a_long_contract_is_left_out_unless_a_task_uses_it(tmp_path, monkeypatch) -> None:
    path = tmp_path / "acme.yaml"
    path.write_text(SPEC)
    documents, _, _ = corpus.cut_of(path)
    long = documents[1].model_copy(update={"content": "x" * 20_001})
    monkeypatch.setattr(corpus, "CONTRACT_CHARS", 20_000)
    assert [p.key for p in corpus.kept("acme", [documents[0], long], set())] == ["GET /things"]
    assert [p.key for p in corpus.kept("acme", [documents[0], long], {("acme", "POST /things")})] == ["GET /things", "POST /things"]
    monkeypatch.setattr(corpus, "CONTRACT_CHARS", 0)
    assert len(corpus.kept("acme", [documents[0], long], set())) == 2


def test_every_operation_a_task_needs_is_among_the_used() -> None:
    needed = corpus.used()
    assert ("slack", "POST /chat.postMessage") in needed and ("github", "GET /user/repos") in needed
    assert ("mail", "GET /contacts") in needed and ("github", "GET /search/issues") in needed
