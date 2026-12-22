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
        description="The task, where it stands, what is decided.",
    )
    pointers: list[Result] = Field(default_factory=list)


class ForkCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    task: str = Field(
        min_length=1,
        description=(
            "What it does and what it answers with, complete on its own: it sees nothing of "
            "this chat but this and the pointers."
        ),
    )
    pointers: list[Result] = Field(
        default_factory=list,
        description="The results of this chat it needs; it reads them by pointer.",
    )
    wait: bool = Field(
        default=False,
        description=(
            "True only when your next step needs its answer: this chat stands still for it."
        ),
    )


class JoinCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    chats: list[Chat] = Field(min_length=1)
    first: bool = False
    timeout: int | None = Field(default=None, ge=1, description="Seconds.")


class StopCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    chats: list[Chat] = Field(min_length=1)


class TellCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    chat: Chat
    text: str = Field(min_length=1)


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
    #: The model that wrote its latest reply; none before its first.
    model: str | None
