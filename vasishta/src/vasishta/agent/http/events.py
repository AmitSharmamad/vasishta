"""What a chat is made of on the wire: what the user sends, the events a turn streams back."""

from datetime import datetime
from typing import Literal

from langchain_core.messages import AIMessage, HumanMessage
from pydantic import BaseModel, Field, JsonValue

from vasishta.agent.providers.langchain.interrupts import TAKEN
from vasishta.agent.providers.langchain.pointers import words
from vasishta.agent.providers.langchain.process import opened, opening
from vasishta.kernel.citation.judge import Judgment
from vasishta.pointers import ResultId, bare
from vasishta.world.core.refusals import Refusal


class Message(BaseModel):
    """What the user sends: words, the paths of files already up, and the model to run on."""

    model_config = {"frozen": True}

    text: str = Field(min_length=1)
    files: list[str] = Field(default_factory=list)
    model: str | None = None


class Decision(BaseModel):
    """The user's answer to a pause: the held calls run, or they do not; the model to run on."""

    model_config = {"frozen": True}

    approve: bool
    model: str | None = None


class Said(BaseModel):
    """The user's own words, when a chat is read back."""

    model_config = {"frozen": True}

    kind: Literal["message"] = "message"
    content: str


class Text(BaseModel):
    model_config = {"frozen": True}

    kind: Literal["text"] = "text"
    content: str


class Thinking(BaseModel):
    """The model's reasoning as it comes, wherever the provider puts it."""

    model_config = {"frozen": True}

    kind: Literal["thinking"] = "thinking"
    content: str


class Candidate(BaseModel):
    """One memory the gate weighed before a model call: standing, the judge's answer, in or out."""

    model_config = {"frozen": True}

    id: str
    kind: Literal["fact", "procedure"]
    body: str
    #: Cosine to the observation; none when read back from the log, which keeps no nearness.
    nearness: float | None = None
    shown: int | None = None
    named: int | None = None
    last_used: str | None = None
    revised: str | None = None
    #: steers, held, or unjudged.
    answer: str
    #: The judge's number, 0 to 1; none when unjudged.
    strength: float | None = None
    #: In the block the model read, or held back.
    injected: bool
    #: The model named it on a call of the reply that followed; known on replay only.
    used: bool = False


class ShownMemories(BaseModel):
    """What the gate did before one model call: every candidate, injected ones first."""

    model_config = {"frozen": True}

    kind: Literal["shown_memories"] = "shown_memories"
    memories: list[Candidate]


class Installing(BaseModel):
    """One service of an install or uninstall batch as it goes: started, then how it ended."""

    model_config = {"frozen": True}

    kind: Literal["installing", "uninstalling"] = "installing"
    name: str
    state: Literal["started", "installed", "removed", "refused"]
    index: int
    total: int
    documents: int | None = None
    refusal: Refusal | None = None
    message: str | None = None


class Usage(BaseModel):
    """One model call's tokens: read, written, and of those read, served from cache."""

    model_config = {"frozen": True}

    kind: Literal["usage"] = "usage"
    input: int
    output: int
    cached: int


class Error(BaseModel):
    """A turn that failed: the stream ends on this."""

    model_config = {"frozen": True}

    kind: Literal["error"] = "error"
    message: str


class ToolCall(BaseModel):
    model_config = {"frozen": True}

    kind: Literal["tool_call"] = "tool_call"
    id: str
    name: str
    call: dict[str, JsonValue]


class ToolResult(BaseModel):
    model_config = {"frozen": True}

    kind: Literal["tool_result"] = "tool_result"
    id: str
    name: str
    result: str
    #: The judge's word on a cited call, for the chat alone; none for a call that cited nothing.
    judgment: Judgment | None = None


class Ask(BaseModel):
    """A confirming call held until the user decides; the description is the tool's own."""

    model_config = {"frozen": True}

    kind: Literal["ask"] = "ask"
    name: str
    call: dict[str, JsonValue]
    description: str
    #: Its tool says the call reaches past the chat, so the desktop asks it, not the chat.
    reaches: bool


class SignIn(BaseModel):
    """A call held until the user connects the service; the refusal names what is short."""

    model_config = {"frozen": True}

    kind: Literal["signin"] = "signin"
    service: str
    refusal: Literal[
        "auth_missing",
        "credential_missing",
        "sign_in_required",
        "credential_expired",
        "credential_rejected",
    ]
    message: str


class Answer(BaseModel):
    model_config = {"frozen": True}

    kind: Literal["answer"] = "answer"
    content: str


class Carried(BaseModel):
    """One result the new chat took along: its pointer, the tool that made it, its reason."""

    model_config = {"frozen": True}

    pointer: ResultId
    tool: str
    reason: str


class Opening(BaseModel):
    """How a chat began when it continued another: that chat, the brief, the results carried."""

    model_config = {"frozen": True}

    kind: Literal["opening"] = "opening"
    chat: str
    brief: str
    pointers: list[Carried]


class Continued(BaseModel):
    """The work went on in another chat: its id, how it opens, the message that moved with it."""

    model_config = {"frozen": True}

    kind: Literal["continued"] = "continued"
    chat: str
    brief: str
    pointers: list[Carried]
    #: The user's message the new chat goes on with; none when the turn was a decision.
    text: str | None


Event = (
    Said
    | Text
    | Thinking
    | ShownMemories
    | Installing
    | Usage
    | ToolCall
    | ToolResult
    | Ask
    | SignIn
    | Answer
    | Error
    | Opening
    | Continued
)


class ChatRow(BaseModel):
    """One chat as the list shows it: named by its first message, placed by its last checkpoint."""

    model_config = {"frozen": True}

    id: str
    name: str
    at: datetime
    #: Its first checkpoint: when the chat began.
    started: datetime


class ChatList(BaseModel):
    """One page of chats, latest activity first: how many this page holds, how many in all."""

    model_config = {"frozen": True}

    count: int
    total: int
    offset: int
    chats: list[ChatRow]


def entered(node: str, state: object) -> list[Said]:
    """The user's messages that waited for the turn, said as each is taken into the chat."""
    messages = state.get("messages", []) if node == TAKEN and isinstance(state, dict) else []
    return [Said(content=words(one.content)) for one in messages if isinstance(one, HumanMessage)]


def moved(chat_id: str, one: dict[str, object], text: str | None) -> Continued:
    """The hand-off as the frontend hears it: the new chat, how it opens, what moved with it."""
    _, brief, rows = opened(opening(chat_id, one)) or ("", "", [])
    carried = [Carried(pointer=a, tool=b, reason=c) for a, b, c in rows]
    return Continued(chat=bare(str(one["chat"])), brief=brief, pointers=carried, text=text)


def thinking(message: AIMessage) -> str:
    """Reasoning text, wherever the provider puts it: `reasoning_content`, or thinking blocks."""
    parts: list[str] = []
    reasoning = message.additional_kwargs.get("reasoning_content")
    if isinstance(reasoning, str) and reasoning.strip():
        parts.append(reasoning)
    if isinstance(message.content, list):
        for part in message.content:
            if isinstance(part, dict) and part.get("type") in ("thinking", "reasoning"):
                text = part.get("thinking") or part.get("reasoning") or part.get("text") or ""
                if isinstance(text, str) and text.strip():
                    parts.append(text)
    return "\n".join(parts)


def usage(message: AIMessage) -> Usage | None:
    """The call's tokens off the message; cache hits are under input_token_details.cache_read."""
    counted = message.usage_metadata
    if not counted:
        return None
    details = counted.get("input_token_details") or {}
    cached = int(details.get("cache_read") or 0)
    return Usage(input=counted["input_tokens"], output=counted["output_tokens"], cached=cached)
