"""What ps lists of each running chat: its place in the tree, what it was asked, its calls."""

from collections.abc import Iterator

from langchain_core.messages import AnyMessage, HumanMessage, ToolMessage

from vasishta.agent.providers.langchain.lookup import model_of, turn_of
from vasishta.agent.providers.langchain.pointers import calls
from vasishta.kernel.process import tree
from vasishta.kernel.process.call import Process
from vasishta.pointers import shown


def going(messages: list[AnyMessage]) -> list[str]:
    """The calls still running in a chat, each as its tool and its reason."""
    answered = {m.tool_call_id for m in messages if isinstance(m, ToolMessage)}
    return [
        f"{call['name']}: {call['args'].get('reason', '')}"
        for call in calls(messages).values()
        if call["id"] not in answered
    ]


def begun(saved: list[AnyMessage], said: str | None) -> list[AnyMessage]:
    """A running chat's messages; before its first save, only the one its turn began on."""
    return saved or [HumanMessage(said or "")]


def running(
    read: dict[str, list[AnyMessage]], children: tree.Children, here: str | None
) -> Iterator[Process]:
    """Each running chat read, as ps lists it; `here` is the chat that asks, none for the page."""
    for chat_id, messages in read.items():
        parents = tree.above(children, chat_id)
        yield Process(
            chat=shown("chat", chat_id),
            here=chat_id == here,
            parent=shown("chat", parents[0]) if parents else None,
            children=[shown("chat", one) for one in children.get(chat_id, [])],
            asked=turn_of(messages)[1],
            calls=going(messages),
            model=model_of(messages),
        )
