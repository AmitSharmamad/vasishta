"""Claude's requests carry two marks in the chat, and read the same from one call to the next."""

from langchain.agents import create_agent
from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, ToolMessage
from langchain_core.messages.ai import UsageMetadata
from pydantic import SecretStr

from tests.world.fakes import Claude, Scripted
from vasishta.agent.providers.langchain.cached import MARK, Cached, marked
from vasishta.agent.providers.langchain.pointers import fill

USED = UsageMetadata(input_tokens=900, output_tokens=100, total_tokens=1000)
ASK = HumanMessage("[user#a1a1a1a1a1a1]\ncount the rain", id="ask")
CALL = {"id": "c1", "name": "read", "args": {}}
REPLY = AIMessage("I look.", id="reply", tool_calls=[CALL], usage_metadata=USED)
RESULT = ToolMessage("[result#b2b2b2b2b2b2]\nthree", id="result", tool_call_id="c1", name="read")
MEMORY = HumanMessage("Memories near what just happened: rain is counted in days")
FILL = HumanMessage(fill(1000, 200_000))


def sent(messages: list[AnyMessage]) -> list[dict[str, object]]:
    """Every block Claude is sent, in order; a reply's words count as one."""
    return [
        block if isinstance(block, dict) else {"text": block}
        for message in messages
        for block in (message.content if isinstance(message.content, list) else [message.content])
    ]


def texts(blocks: list[dict[str, object]]) -> list[str]:
    """The words of the marked blocks."""
    return [str(block["text"]) for block in blocks if "cache_control" in block]


def plain(blocks: list[dict[str, object]]) -> list[dict[str, object]]:
    return [{key: value for key, value in b.items() if key != "cache_control"} for b in blocks]


def test_the_marks_stand_on_the_users_message_and_on_the_last_one_before_the_fill_line() -> None:
    blocks = sent(marked([ASK, MEMORY, REPLY, RESULT, FILL], [ASK, REPLY, RESULT]))
    asked, result = texts(blocks)
    assert "count the rain" in asked
    assert "three" in result
    assert "ctx window" in str(blocks[-1])


def test_before_the_first_reply_there_is_no_fill_line_and_the_last_message_is_marked() -> None:
    blocks = sent(marked([ASK, MEMORY], [ASK]))
    assert [b["cache_control"] for b in blocks] == [MARK, MARK]


def test_the_next_call_begins_with_what_the_last_mark_kept() -> None:
    first = sent(marked([ASK, MEMORY], [ASK]))
    second = sent(marked([ASK, MEMORY, REPLY, RESULT, FILL], [ASK, REPLY, RESULT]))
    assert plain(second)[: len(first)] == plain(first)


def test_the_next_turn_begins_with_the_marked_message_though_the_memories_are_gone() -> None:
    later = HumanMessage("[user#c3c3c3c3c3c3]\nand the snow?", id="later")
    first = sent(marked([ASK, MEMORY], [ASK]))
    second = sent(marked([ASK, REPLY, RESULT, later, FILL], [ASK, REPLY, RESULT, later]))
    assert plain(second)[0] == plain(first)[0]
    assert "count the rain" in texts(first)[0]


async def test_claude_is_sent_the_marks_and_other_models_the_messages_as_they_were() -> None:
    claude = Claude(model="claude-opus-5-6", api_key=SecretStr("test-only"))
    other = Scripted(replies=[AIMessage("done")])
    for one in (claude, other):
        await create_agent(one, [], middleware=[Cached()]).ainvoke({"messages": [ASK]})
    assert claude.seen[0].content == [{"type": "text", "text": ASK.content, "cache_control": MARK}]
    assert other.seen[0][0].content == ASK.content
