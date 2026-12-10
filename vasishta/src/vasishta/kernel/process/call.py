"""What the chat tools take and answer: new, fork, join, stop, tell and ps; a chat is chat#hash."""

from typing import Literal

from pydantic import BaseModel, Field

from vasishta.pointers import Chat, Result

#: Where a chat stands: a turn running, held for the user's answer, or at rest with or without
#: a final answer.
State = Literal["running", "waiting on the user", "answered", "no answer"]


class NewCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    brief: str = Field(
        min_length=1,
        description="What the new chat starts from: the task, where it stands, what is decided.",
    )
    pointers: list[Result] = Field(
        default_factory=list,
        description="Results of this chat the new one will need, result#hash each.",
    )


class ForkCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    task: str = Field(
        min_length=1, description="What the forked chat does, and what it answers with."
    )
    pointers: list[Result] = Field(
        default_factory=list,
        description="Results of this chat the forked one will need, result#hash each.",
    )
    wait: bool = Field(
        default=True,
        description="Leave out to wait for its answer. Say false only when this chat has its own "
        "work meanwhile: the call answers at once, and the answer reaches you on its own.",
    )


class JoinCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    chats: list[Chat] = Field(min_length=1, description="The chats to wait for, chat#hash each.")
    first: bool = Field(default=False, description="True: back as soon as one of them ends.")
    timeout: int | None = Field(
        default=None, ge=1, description="Seconds at most; back with where each one stands."
    )


class StopCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    chats: list[Chat] = Field(
        min_length=1, description="Chats this one forked, chat#hash each; theirs stop with them."
    )


class TellCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    chat: Chat = Field(description="The chat to tell, chat#hash.")
    text: str = Field(min_length=1, description="What it is told, in your words.")


class PsCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}


class Joined(BaseModel):
    """A chat as fork and join answer it: where it stands, and its final answer once it has one."""

    model_config = {"frozen": True}

    chat: str
    state: State
    answer: str | None = None


class Stopped(BaseModel):
    model_config = {"frozen": True}

    chats: list[str]


class Told(BaseModel):
    model_config = {"frozen": True}

    chat: str


class Process(BaseModel):
    """One running chat as ps lists it."""

    model_config = {"frozen": True}

    chat: str
    #: The chat that called ps.
    here: bool
    #: The chat that forked it; none for one the user opened.
    parent: str | None
    children: list[str]
    #: The words its turn answers: the user's message, or the task it was forked for.
    asked: str
    #: Its calls still running, each as its tool and reason.
    calls: list[str]
