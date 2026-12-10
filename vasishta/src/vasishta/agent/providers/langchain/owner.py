"""Whose turn it is and what it lends: the user rides the config beside the chat and its calls."""

from collections.abc import Awaitable, Callable, Collection, Coroutine, Mapping
from dataclasses import dataclass
from uuid import UUID

from langchain_core.messages import HumanMessage, ToolMessage
from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.base import CheckpointMetadata
from langgraph.config import get_config

from vasishta.kernel.process.call import State

#: The two keys a turn runs under; the checkpointer copies both onto every checkpoint it writes.
CHAT = "thread_id"
OWNER = "user_id"
#: The key a turn's config carries its arrivals under; a run with none waits on every call.
ARRIVALS = "arrivals"
#: What arrives for a chat while its turn runs: a late result, an event, or a user's message.
Arrived = HumanMessage | ToolMessage


@dataclass(frozen=True)
class Arrivals:
    """What a turn lends its calls: where one runs apart, and where what has arrived is taken.

    And the moves the chat tools make on the user's chats, run by the server.
    """

    apart: Callable[[Coroutine[object, object, ToolMessage]], None]
    taken: Callable[[], list[Arrived]]
    #: A chat begun on its first message, as one forked from this chat.
    open: Callable[[str, HumanMessage], None]
    #: Back once a chat has no turn running, nothing waiting for it, and waits on no one.
    ended: Callable[[str], Awaitable[None]]
    #: Where a chat stands, and its final answer once it has one.
    state: Callable[[str], Awaitable[tuple[State, str | None]]]
    #: A chat cut where it is, with every chat forked from it.
    stop: Callable[[str], None]
    #: A message into a chat, taken in before its next model call; one at rest begins a turn.
    tell: Callable[[str, HumanMessage], Awaitable[None]]
    #: Back once another chat tells this one something.
    heard: Callable[[], Awaitable[None]]
    #: Each chat that forked, with the chats it forked.
    children: Mapping[str, list[str]]
    #: The chats with a turn running now.
    running: Collection[str]


def config_for(chat_id: str, user_id: UUID) -> RunnableConfig:
    """The config a turn runs under: the chat, and the user it runs for."""
    return RunnableConfig(configurable={CHAT: chat_id, OWNER: str(user_id)})


def chat_of() -> str:
    """The chat this call runs in, read where a tool or a middleware runs."""
    return str(get_config()["configurable"][CHAT])


def user_of() -> UUID:
    """The user this call runs for, read where a tool or a middleware runs."""
    return UUID(str(get_config()["configurable"][OWNER]))


def owns(user_id: UUID, metadata: CheckpointMetadata | None) -> bool:
    """Whether a checkpoint is this user's: it was written under their config."""
    return metadata is not None and dict(metadata).get(OWNER) == str(user_id)


def carrying(config: RunnableConfig, lent: Arrivals) -> RunnableConfig:
    """The config with the turn's arrivals on it, read where a call is made."""
    config["configurable"][ARRIVALS] = lent
    return config


def lent() -> Arrivals | None:
    """The running turn's arrivals, read where a tool or a hook runs; none on a run without."""
    found = get_config()["configurable"].get(ARRIVALS)
    return found if isinstance(found, Arrivals) else None
