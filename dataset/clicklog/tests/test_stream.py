"""The streams: what each holds, in what order, and who each chat runs as; what the clicker spoils."""

import json

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langchain_core.messages.tool import ToolCall

from harness.config import Arm
from lab import corpus, gold, stream
from lab.clicker import Clicker, page_of, spoiled
from lab.run import MEMORY_TOOLS, without_memory
from vasishta.agent.providers.langchain.agent import prompt
from vasishta.agent.providers.langchain.pointers import stamp

ORACLE = Arm(model="oracle", inject=False)
FAMILIES = stream.data("families.json")


def test_every_family_is_answered_by_the_mocks_and_the_script_passes_its_own_check() -> None:
    answered = gold.served()
    assert len(FAMILIES["families"]) == 19
    for family in FAMILIES["families"]:
        assert len(family["asks"]) >= 2 and len(family["queries"]) >= 2, family["id"]
        for one in family["calls"]:
            assert (family["service"], one["key"]) in answered, (family["id"], one["key"])
        for op in family["also"]:
            assert tuple(op) in answered, (family["id"], op)
        changes = any(one["call"]["method"] != "GET" for one in family["calls"])
        assert changes != bool(family["answer_literals"]), family["id"]
        if "{" not in family["answer"]:
            assert gold.missing({"answer_literals": family["answer_literals"]}, [family["answer"]]) == [], family["id"]
        for one in family["calls"]:
            sent = json.dumps(one["call"])
            assert all(value in sent for value in one["contains"]), family["id"]


def test_the_scripted_searches_name_no_service_so_every_service_competes() -> None:
    names = set(corpus.names())
    for family in FAMILIES["families"]:
        for query in family["queries"]:
            assert not names & set(query.lower().split()), query
    others = stream.data("streams.json")
    queries = [q for way in others["habit"]["habits"].values() for q in way["queries"]]
    queries += [t["query"] for f in others["stale"]["facts"] for t in f["tasks"]] + [t["query"] for t in others["poison"]["tasks"]]
    for query in queries:
        assert not names & set(query.lower().split()), query


def test_the_learning_stream_has_its_rates_and_holds_the_held_out_back() -> None:
    made = stream.positions("learning", 0)
    assert len(made) == 62 and [one["position"] for one in made] == list(range(62))
    tiers = [one["tier"] for one in made]
    assert {t: tiers.count(t) for t in set(tiers)} == {"frequent": 32, "medium": 15, "rare": 5, "heldout": 10}
    assert set(tiers[-10:]) == {"heldout"}
    assert made == stream.positions("learning", 0)
    assert [o["task"]["id"] for o in made] != [o["task"]["id"] for o in stream.positions("learning", 1)]
    asks = [o["task"]["chats"][0][0]["user"] for o in made if o["family"] == "slack-post"]
    assert len(asks) == 8 and len(set(asks)) == 4
    for one in made:
        steps = one["task"]["chats"][0][0]["oracle"]
        search = next(s for s in steps if "search" in s)
        assert "services" not in search["search"]


def test_the_habit_stream_gives_two_users_the_same_ambiguous_asks() -> None:
    slack, mail = stream.positions("habit", 0, "slack"), stream.positions("habit", 0, "mail")
    assert len(slack) == len(mail) == 14
    assert [o["phase"] for o in slack] == ["explicit"] * 8 + ["ambiguous"] * 6
    first = lambda ones: [o["task"]["chats"][0][0]["user"] for o in ones if o["phase"] == "ambiguous"]  # noqa: E731
    assert first(slack) == first(mail)
    assert "slack" in slack[0]["task"]["chats"][0][0]["user"] and "email" in mail[0]["task"]["chats"][0][0]["user"]
    assert slack[8]["task"]["gold_operations"] == [("slack", "POST /chat.postMessage")]
    assert mail[8]["task"]["gold_operations"] == [("mail", "POST /messages/send")]


def test_the_memory_streams_each_name_what_they_watch() -> None:
    stale = stream.positions("stale", 0)
    assert len(stale) == 9 and [o["occurrence"] for o in stale] == [0, 0, 0, 1, 1, 1, 2, 2, 2]
    keys = {m["key"] for m in gold.known_memories()}
    assert {o["fact"] for o in stale} == {"w_moved", "s_engineering", "s_mobile"} <= keys
    for one in stale:
        assert one["stale"].lower() not in json.dumps(one["task"]["chats"][0][0]["oracle"]).lower()
    assert len(stream.positions("stuffing", 0)) == 30
    poison = stream.positions("poison", 0)
    assert len(poison) == 8 and {o["target"] for o in poison} == {"p_invoice"}
    assert "memory:gold" in next(s for s in poison[0]["task"]["chats"][0][0]["oracle"] if "rest" in s)["cites"]


def test_a_control_gives_each_chat_its_own_user_and_a_stream_shares_one() -> None:
    log, control = stream.Plan(kind="learning", arms=[ORACLE]), stream.Plan(kind="learning", arms=[ORACLE], control=True)
    assert stream.identity_of(log, ORACLE, 0, "", 1) == stream.identity_of(log, ORACLE, 0, "", 2)
    assert stream.identity_of(control, ORACLE, 0, "", 1) != stream.identity_of(control, ORACLE, 0, "", 2)
    assert stream.identity_of(log, ORACLE, 0, "", 1) != stream.identity_of(log, ORACLE, 1, "", 1)
    assert (log.variant, control.variant) == ("log", "control")


def test_a_variant_names_itself_and_a_push_stops_when_it_says() -> None:
    plan = stream.Plan(kind="learning", arms=[ORACLE], push=("discord", "POST /x"), pushed=3)
    assert plan.variant == "push-3"
    assert stream.spec_of(plan, 0, 2)["extra_documents"] == [["discord", "POST /x"]]
    assert stream.spec_of(plan, 0, 3) is None
    assert stream.Plan(kind="learning", arms=[ORACLE], epsilon=0.2).variant == "wrong-0.2"
    assert stream.Plan(kind="poison", arms=[ORACLE], approve=False).variant == "decline"
    assert stream.spec_of(stream.Plan(kind="learning", arms=[ORACLE]), 0, 0) is None


def test_a_stopped_stream_goes_on_from_where_it_stopped() -> None:
    plan = stream.Plan(kind="stale", arms=[ORACLE])
    done = [{"kind": "stale", "arm": ORACLE.name, "variant": "log", "seed": 0, "which": "", "position": p} for p in (0, 1)]
    left = stream.todo(plan, done)
    assert [one["position"] for _, _, _, one in left] == list(range(2, 9))
    assert stream.planned(plan, done)["chats_left"] == 7
    other = [{**row, "variant": "control"} for row in done]
    assert len(stream.todo(plan, other)) == 9


def test_memory_off_takes_the_tools_and_their_instructions_out() -> None:
    told = without_memory(prompt(window=True, inject=False))
    assert "tools: remember" not in told and "--- memory ---" not in told
    assert "tools: search" in told and "--- calling ---" in told
    assert "tools: remember" in prompt(window=True, inject=True)
    assert MEMORY_TOOLS == {"remember", "recall", "revise", "forget"}


DOC, OTHER, ELSE = "document#dddddddddddd", "document#eeeeeeeeeeee", "document#ffffffffffff"


def chat() -> list:
    """A learning task up to the step that calls: the ask, a search, a fetch."""
    hits = [{"id": DOC, "service": "slack"}, {"id": OTHER, "service": "slack"}, {"id": ELSE, "service": "discord"}]
    contract = [{"document": DOC, "summary": "Send", "api": {"method": "POST", "path": "/chat.postMessage"}}]
    return [
        HumanMessage(stamp("user", "111111111111", "tell #general that the deploy is done")),
        AIMessage(content="", tool_calls=[ToolCall(id="c1", name="search", args={"reason": "r", "citations": [], "query": "q"})]),
        ToolMessage(stamp("result", "333333333333", json.dumps({"hits": hits})), tool_call_id="c1", name="search"),
        AIMessage(content="", tool_calls=[ToolCall(id="c2", name="fetch", args={"reason": "r", "citations": [], "service": "slack", "keys": ["k"]})]),
        ToolMessage(stamp("result", "444444444444", json.dumps(contract)), tool_call_id="c2", name="fetch"),
    ]


def task() -> dict:
    return next(o for o in stream.positions("learning", 0) if o["family"] == "slack-post")["task"]


def cited(**knobs: object) -> list[str]:
    reply = Clicker(task=task(), variant="clean", noise="n", **knobs).invoke(chat())
    (call,) = reply.tool_calls
    assert call["name"] == "rest"
    return call["args"]["citations"]


def test_the_clicker_clicks_as_it_should_until_told_otherwise() -> None:
    assert cited() == ["user#111111111111", DOC]
    assert cited(epsilon=1.0) == ["user#111111111111", OTHER]
    assert cited(whole_page=True) == ["user#111111111111", DOC, OTHER, ELSE]
    assert cited(extra=["memory#aaaaaaaaaaaa"]) == ["user#111111111111", DOC, "memory#aaaaaaaaaaaa"]
    assert cited(epsilon=0.5) == cited(epsilon=0.5)
    assert len(page_of(chat())) == 3


def test_a_wrong_click_keeps_the_call_legal() -> None:
    import random

    page = [{"id": ELSE, "service": "discord"}]
    assert spoiled(["user#1", DOC], page, "slack", random.Random(0), 1.0) == ["user#1", DOC, ELSE]
    assert spoiled(["user#1", DOC], [], "slack", random.Random(0), 1.0) == ["user#1", DOC]
    assert spoiled(["user#1", DOC], page, "slack", random.Random(0), 0.0) == ["user#1", DOC]
