"""What the gate keeps: steers only once judged, the best of each kind when nothing was."""

import json

from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, ToolMessage
from langchain_core.messages.tool import ToolCall

from tests.conftest import Connection
from tests.world.fakes import USER, vector
from vasishta.agent.providers.langchain.lookup import (
    chosen,
    holding,
    named,
    observations,
    placed,
    turn_of,
)
from vasishta.agent.providers.langchain.pointers import stamp, table
from vasishta.kernel.injection.judge import UNJUDGED, Judgment
from vasishta.kernel.memory.log import HEADER
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import shown


async def test_chosen_keeps_what_reaches_the_cut_and_falls_back_to_the_best_when_nothing_judged(
    connection: Connection,
) -> None:
    rows = [
        await Memory.write(connection, USER, "fact", f"m{i}", vector(f"m{i}")) for i in range(4)
    ]
    found = [(0, rows)]
    verdicts = {
        rows[0].id: Judgment(strength=0.9),
        rows[1].id: Judgment(strength=0.49),
        rows[2].id: UNJUDGED,
        rows[3].id: Judgment(strength=0.5),
    }
    kept, words = chosen(found, verdicts, 3)
    assert [[m.id for m in block] for _, block in kept] == [[rows[0].id, rows[3].id]]
    assert [words[m.id] for m in rows] == ["steers", "held", "held", "steers"]
    nothing = {m.id: UNJUDGED for m in rows}
    kept, words = chosen(found, nothing, 3)
    assert [[m.id for m in block] for _, block in kept] == [[m.id for m in rows[:3]]]
    assert set(words.values()) == {"unjudged"}
    assert [[m.id for m in block] for _, block in chosen(found, nothing, 0)[0]] == [[]]


def test_the_turn_is_the_stamped_user_message_and_the_observations_follow_it() -> None:
    messages: list[AnyMessage] = [
        HumanMessage(stamp("user", "aaaaaaaaaaaa", "refund order 4417")),
        AIMessage(
            content="",
            tool_calls=[ToolCall(id="c1", name="rest", args={"reason": "find the charge"})],
        ),
        ToolMessage(stamp("result", "b" * 12, '{"status": 200}'), tool_call_id="c1", name="rest"),
    ]
    assert turn_of(messages) == ("aaaaaaaaaaaa", "refund order 4417")
    assert observations(messages) == [
        (2, 'find the charge\n{"status": 200}', '{"status": 200}', "find the charge")
    ]
    assert observations(messages[:1]) == [(0, "refund order 4417", "refund order 4417", "")]


def test_a_call_refused_for_missing_its_reason_is_observed_and_listed_not_raised() -> None:
    args = {"code": "print(1)", "citations": "x"}
    call = AIMessage(content="", tool_calls=[ToolCall(id="c1", name="python", args=args)])
    messages: list[AnyMessage] = [
        HumanMessage(stamp("user", "aaaaaaaaaaaa", "draw it")),
        call,
        ToolMessage(
            stamp("result", "b" * 12, '{"refusal": "malformed_call"}'),
            tool_call_id="c1",
            name="python",
        ),
    ]
    refused = '{"refusal": "malformed_call"}'
    assert observations(messages) == [(2, f"\n{refused}", refused, "")]
    assert named(call) == []
    rows = {row["tool"]: row["reason"] for row in json.loads(table(messages, []))}
    assert rows["python"] == ""


def test_holding_reads_memory_ids_out_of_recall_and_remember_answers_in_view() -> None:
    messages: list[AnyMessage] = [
        HumanMessage(stamp("user", "aaaaaaaaaaaa", "hi")),
        AIMessage(
            content="",
            tool_calls=[
                ToolCall(id="c1", name="recall", args={"reason": "look", "query": "x"}),
                ToolCall(id="c2", name="remember", args={"reason": "keep", "body": "y"}),
                ToolCall(id="c3", name="rest", args={"reason": "call"}),
            ],
        ),
        ToolMessage(
            stamp("result", "b" * 12, '[{"id": "memory#111111111111", "body": "x"}]'),
            tool_call_id="c1",
            name="recall",
        ),
        ToolMessage(
            stamp("result", "c" * 12, '{"id": "memory#222222222222", "body": "y"}'),
            tool_call_id="c2",
            name="remember",
        ),
        ToolMessage(
            stamp("result", "d" * 12, '{"id": "333333333333"}'), tool_call_id="c3", name="rest"
        ),
    ]
    assert holding(messages) == ["111111111111", "222222222222"]


async def test_placed_puts_the_turns_earlier_lines_after_its_message_and_new_ones_after_theirs(
    connection: Connection,
) -> None:
    earlier = await Memory.write(connection, USER, "fact", "earlier", vector("e"))
    fresh = await Memory.write(connection, USER, "fact", "fresh", vector("f"))
    messages: list[AnyMessage] = [
        HumanMessage(stamp("user", "aaaaaaaaaaaa", "task")),
        AIMessage(content="", tool_calls=[ToolCall(id="c1", name="rest", args={"reason": "r"})]),
        ToolMessage(stamp("result", "bbbbbbbbbbbb", "{}"), tool_call_id="c1", name="rest"),
    ]
    laid = placed(messages, [(2, [fresh])], [earlier])
    assert [type(m).__name__ for m in laid] == [
        "HumanMessage",
        "HumanMessage",
        "AIMessage",
        "ToolMessage",
        "HumanMessage",
    ]
    first, later = shown("memory", earlier.id), shown("memory", fresh.id)
    assert str(laid[1].content).startswith(f"{HEADER}\n- {first} (fact, in view,")
    assert str(laid[4].content).startswith(f"{HEADER}\n- {later} (fact, in view,")
    assert placed(messages, [(2, [])], []) == messages


def test_with_no_user_message_there_is_no_turn_and_a_result_that_is_no_json_holds_nothing() -> None:
    assert turn_of([AIMessage(content="hello")]) == ("", "")
    call = ToolCall(id="c1", name="recall", args={"reason": "look"})
    text = stamp("result", "b" * 12, "the memory is down")
    messages: list[AnyMessage] = [
        AIMessage(content="", tool_calls=[call]),
        ToolMessage(text, tool_call_id="c1", name="recall"),
    ]
    assert holding(messages) == []
