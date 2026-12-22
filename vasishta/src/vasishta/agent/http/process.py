"""The chat tools' moves, run by the server: a chat forked, waited on, told, and where it stands."""

import asyncio
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from functools import partial
from uuid import UUID

from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AIMessage, HumanMessage
from langchain_core.runnables import RunnableConfig
from langgraph.callbacks import GraphCallbackHandler, GraphInterruptEvent
from langgraph.types import StateSnapshot

from vasishta.agent.http.turns import WAIT_MOST, Payload, Turns
from vasishta.agent.providers.langchain import pointers
from vasishta.agent.providers.langchain.owner import CHAT, Arrivals, carrying, config_for
from vasishta.agent.providers.langchain.pointers import unstamped, words
from vasishta.kernel.process import tree
from vasishta.kernel.process.call import State
from vasishta.pointers import shown

#: How a turn of any of the user's chats is begun on one model: the chat, then what it takes in.
Opens = Callable[[str, Payload], AsyncIterator[str]]


def answer(held: StateSnapshot) -> str:
    """What the agent said as its turn ended; nothing when the turn was stopped or failed."""
    messages = held.values.get("messages", [])
    last = messages[-1] if messages else None
    if not isinstance(last, AIMessage) or last.tool_calls:
        return ""
    return unstamped(words(last.content)).strip()


def lend(turns: Turns, chat_id: str, user_id: UUID, opens: Opens) -> RunnableConfig:
    """What the chat's running turn runs under: whose it is, where its late results go.

    And the chat tools' moves, made from this chat.
    """
    again = turns.running[chat_id].again
    lent = Arrivals(
        partial(turns.apart, chat_id, again),
        partial(turns.taken, chat_id),
        partial(fork, turns, chat_id, opens),
        partial(ended, turns),
        partial(state, turns),
        turns.cut,
        partial(tell, turns, opens),
        partial(heard, turns, chat_id),
        turns.children,
        turns.running.keys(),
    )
    config = carrying(config_for(chat_id, user_id), lent)
    config["callbacks"] = [Paused(turns, chat_id, opens)]
    return config


@dataclass(frozen=True, eq=False)
class Paused(GraphCallbackHandler):
    """Tells the chat that forked this one when it pauses for the user."""

    turns: Turns
    chat_id: str
    opens: Opens

    async def on_interrupt(self, event: GraphInterruptEvent) -> None:
        del event
        parents = tree.above(self.turns.children, self.chat_id)
        if parents:
            said = f"{shown('chat', self.chat_id)}, forked from this chat, is waiting on the user."
            await tell(self.turns, self.opens, parents[0], pointers.heard(said))


def fork(turns: Turns, parent: str, opens: Opens, chat_id: str, first: HumanMessage) -> None:
    """A chat begun on its first message, below the chat that forked it."""
    turns.children.setdefault(parent, []).append(chat_id)
    turns.begin(chat_id, partial(opens, chat_id), InputAgentState(messages=[first]), 0)


async def state(turns: Turns, chat_id: str) -> tuple[State, str | None]:
    """Where a chat stands, and its final answer once it is at rest with one."""
    held = await turns.graph.aget_state(RunnableConfig(configurable={CHAT: chat_id}))
    if chat_id in turns.running or any(task.interrupts for task in held.tasks):
        return ("running" if chat_id in turns.running else "waiting on the user"), None
    said = answer(held)
    return ("answered", said) if said else ("no answer", None)


async def ended(turns: Turns, chat_id: str) -> None:
    """Back once no turn of the chat runs, nothing waits for it, and it waits on no one."""
    while True:
        running = turns.running.get(chat_id)
        if running is not None:
            await asyncio.wait([running.task])
        elif (
            turns.waiting.get(chat_id) or (await state(turns, chat_id))[0] == "waiting on the user"
        ):
            await turns.began(chat_id, WAIT_MOST)
        else:
            return


async def tell(turns: Turns, opens: Opens, chat_id: str, message: HumanMessage) -> None:
    """A message into the chat's wait, and whoever in it waits to be told let go.

    A chat at rest begins a turn on it.
    """
    turns.waiting.setdefault(chat_id, []).append(message)
    for seen in turns.listening.pop(chat_id, []):
        if not seen.done():
            seen.set_result(None)
    await turns.wake(chat_id, partial(opens, chat_id))


async def heard(turns: Turns, chat_id: str) -> None:
    """Back once another chat tells this one something."""
    seen: asyncio.Future[None] = asyncio.get_running_loop().create_future()
    turns.listening.setdefault(chat_id, []).append(seen)
    try:
        await seen
    finally:
        # Left unheard, as when the chats waited on end first, it must not be let go later.
        if seen in turns.listening.get(chat_id, []):
            turns.listening[chat_id].remove(seen)
