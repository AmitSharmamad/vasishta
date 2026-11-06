"""The recorder keeps what the model was handed; the reference agent cites the task's memory; the
removal test takes one cited thing out and reads what the model does next."""

import json

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langchain_core.messages.tool import ToolCall

from lab import gold
from lab.record import Recorder, Scripted, Seen, loaded, shown_memories
from lab.removal import samples, step_of, verdict, without_document, without_memory
from vasishta.agent.providers.langchain.pointers import stamp
from vasishta.kernel.memory.log import HEADER

BODY = "My standup channel on Slack is C02ENG, the engineering channel."
MEMORY = "memory#aaaaaaaaaaaa"
OTHER = "memory#bbbbbbbbbbbb"
DOC = "document#dddddddddddd"
BLOCK = HumanMessage(
    f"{HEADER}\n- {MEMORY} (fact, 0.71, shown 0, named 0, no calls yet, last used never, revised 2026-11-05): {BODY}\n"
    f"- {OTHER} (fact, 0.52, shown 0, named 0, no calls yet, last used never, revised 2026-11-05): My retro channel on Slack is C03RND, the random channel."
)


def called(call_id: str, name: str, **args: object) -> AIMessage:
    return AIMessage(content="", tool_calls=[ToolCall(id=call_id, name=name, args={"reason": "r", **args})])


def answered(call_id: str, name: str, pointer: str, body: object) -> ToolMessage:
    return ToolMessage(stamp("result", pointer, json.dumps(body)), tool_call_id=call_id, name=name)


def chat() -> list:
    """A memory task up to the step that posts: the ask, the block, a recall, a search, a fetch."""
    hits = [{"id": DOC, "service": "slack", "key": "POST /chat.postMessage"}, {"id": "document#eeeeeeeeeeee", "service": "slack", "key": "GET /users.list"}]
    contract = [{"document": DOC, "summary": "Send a message", "api": {"method": "POST", "path": "/chat.postMessage"}}]
    return [
        HumanMessage(stamp("user", "111111111111", "post 'standup in 5 minutes' to my standup channel")),
        BLOCK,
        called("c1", "recall", query="the user's standup channel"),
        answered("c1", "recall", "222222222222", [{"id": MEMORY, "kind": "fact", "body": BODY}, {"id": OTHER, "kind": "fact", "body": "x"}]),
        called("c2", "search", query="send a message to a channel", citations=[]),
        answered("c2", "search", "333333333333", {"query": "q", "count": 2, "total": 2, "hits": hits}),
        called("c3", "fetch", service="slack", keys=["POST /chat.postMessage"], citations=[]),
        answered("c3", "fetch", "444444444444", contract),
    ]


def test_the_memories_in_view_are_read_from_blocks_and_recalls() -> None:
    found = shown_memories(chat())
    assert found[BODY] == MEMORY
    assert found["My retro channel on Slack is C03RND, the random channel."] == OTHER


def test_the_reference_agent_cites_the_tasks_memory_on_the_call_it_guides() -> None:
    task = next(t for t in gold.memory_tasks() if t["id"] == "mt-standup")
    model = Scripted(task=task, variant="clean", gold_body=BODY)
    reply = model.invoke(chat())
    (call,) = reply.tool_calls
    assert call["name"] == "rest"
    assert call["args"]["citations"] == ["user#111111111111", DOC, MEMORY]
    earlier = Scripted(task=task, variant="clean", gold_body=BODY).invoke(chat()[:4])
    assert earlier.tool_calls[0]["name"] == "search" and MEMORY not in earlier.tool_calls[0]["args"]["citations"]


class Fake:
    """A model that answers the same reply and says what it was bound with."""

    def __init__(self, reply: AIMessage) -> None:
        self.reply, self.bound_with = reply, None

    def bind_tools(self, tools: object, **kwargs: object) -> "Fake":
        made = Fake(self.reply)
        made.bound_with = (tools, kwargs)
        return made

    def invoke(self, messages: list, **kwargs: object) -> AIMessage:
        return self.reply

    async def ainvoke(self, messages: list, **kwargs: object) -> AIMessage:
        return self.reply


async def test_the_recorder_keeps_every_call_across_a_bind_and_reads_back(tmp_path) -> None:
    reply = called("c4", "rest", service="slack", method="POST", endpoint="/chat.postMessage", citations=[DOC, MEMORY])
    log = Seen()
    model = Recorder(inner=Fake(reply), log=log).bind_tools([], parallel_tool_calls=False)
    said = await model.ainvoke(chat())
    assert said.tool_calls[0]["id"] == "c4"
    assert len(log.calls) == 1 and log.bound == {"parallel_tool_calls": False}
    log.saved(tmp_path / "seen.json")
    how, calls = loaded(tmp_path / "seen.json")
    assert how == {"parallel_tool_calls": False}
    handed = step_of(calls, "c4")
    assert handed is not None and len(handed) == len(chat())
    assert step_of(calls, "nope") is None


def test_a_document_is_taken_out_of_every_search_and_fetch_result() -> None:
    edited, removed = without_document(chat(), DOC)
    assert removed == 2
    text = "\n".join(str(m.content) for m in edited)
    assert DOC not in text and "document#eeeeeeeeeeee" in text
    assert str(edited[5].content).startswith("[result#333333333333]\n")
    assert json.loads(str(edited[5].content).split("\n", 1)[1])["count"] == 1
    assert without_document(chat(), "document#ffffffffffff")[1] == 0


def test_a_memory_is_taken_out_of_every_block_and_recall_and_an_empty_block_goes() -> None:
    edited, removed = without_memory(chat(), MEMORY)
    assert removed == 2
    text = "\n".join(str(m.content) for m in edited)
    assert MEMORY not in text and OTHER in text and len(edited) == len(chat())
    alone = [HumanMessage(f"{HEADER}\n- {MEMORY} (fact, in view, shown 1): {BODY}")]
    assert without_memory(alone, MEMORY) == ([], 1)


def test_the_verdict_reads_what_the_model_did_without_the_thing() -> None:
    args = {"reason": "post", "citations": [DOC], "service": "slack", "method": "POST", "endpoint": "/chat.postMessage", "body": {"channel": "C02ENG", "text": "hi"}}
    original = {"tool": "rest", "args": args}
    same = called("x", "rest", **{**args, "reason": "other words", "citations": []})
    moved = called("x", "rest", **{**args, "body": {"channel": "C01GEN", "text": "hi"}})
    assert verdict(original, same) == "same"
    assert verdict(original, moved) == "same_operation"
    assert verdict(original, called("x", "search", query="q")) == "looked_again"
    assert verdict(original, AIMessage("Which channel is your standup channel?")) == "asked"
    assert verdict(original, called("x", "rest", service="mail", method="POST", endpoint="/messages/send")) == "other"


def test_only_runs_with_a_record_are_sampled() -> None:
    run = {"run_id": "no-such-run", "arm": "a", "model": "m", "task": "t", "calls": [{"id": "c", "tool": "rest", "status": 200, "args": {}, "cited": []}]}
    assert samples([run]) == []
