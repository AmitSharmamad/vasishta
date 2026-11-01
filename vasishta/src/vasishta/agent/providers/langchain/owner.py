"""Whose turn it is: the user rides the config beside the chat, so each checkpoint says whose."""

from uuid import UUID

from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.base import CheckpointMetadata
from langgraph.config import get_config

#: The two keys a turn runs under; the checkpointer copies both onto every checkpoint it writes.
CHAT = "thread_id"
OWNER = "user_id"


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
