"""The scripted agent reads its own results for the pointers it cites, and renders its answers."""

import json

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from harness.oracle import cited, rendered
from vasishta.agent.providers.langchain.pointers import stamp

USER = "aaaaaaaaaaaa"
SEARCH = "bbbbbbbbbbbb"
FETCH = "cccccccccccc"
REST = "dddddddddddd"
RECALL = "eeeeeeeeeeee"


def messages() -> list:
    hits = {"hits": [{"id": "document#111111111111", "key": "GET /user/repos"}]}
    docs = [{"document": "document#111111111111", "api": {"method": "GET", "path": "/user/repos"}}]
    body = {"status": 200, "body": [{"name": "vasishta"}, {"name": "payments"}]}
    found = [{"id": "memory#222222222222", "kind": "fact", "body": "standup channel C01GEN"}]
    return [
        HumanMessage(stamp("user", USER, "list my repos")),
        AIMessage("", tool_calls=[{"id": "c0", "name": "recall", "args": {}}]),
        ToolMessage(stamp("result", RECALL, json.dumps(found)), tool_call_id="c0", name="recall"),
        AIMessage("", tool_calls=[{"id": "c1", "name": "search", "args": {}}]),
        ToolMessage(stamp("result", SEARCH, json.dumps(hits)), tool_call_id="c1", name="search"),
        AIMessage("", tool_calls=[{"id": "c2", "name": "fetch", "args": {}}]),
        ToolMessage(stamp("result", FETCH, json.dumps(docs)), tool_call_id="c2", name="fetch"),
        AIMessage("", tool_calls=[{"id": "c3", "name": "rest", "args": {}}]),
        ToolMessage(stamp("result", REST, json.dumps(body)), tool_call_id="c3", name="rest"),
    ]


def test_every_cite_word_resolves_to_the_pointer_it_names() -> None:
    got = cited(["user", "user:0", "doc:GET /user/repos", "search:last", "search:all", "last", "result:rest:0", "memory:recall:0", "doc:nothing"], messages())
    assert got == [f"user#{USER}", f"user#{USER}", "document#111111111111", f"result#{SEARCH}", f"result#{SEARCH}", f"result#{REST}", f"result#{REST}", "memory#222222222222"]


def test_answers_render_counts_names_and_fields() -> None:
    assert rendered("You have {len} repositories: {names}.", messages()) == "You have 2 repositories: vasishta, payments."
