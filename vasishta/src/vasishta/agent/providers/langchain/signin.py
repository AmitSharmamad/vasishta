"""A call the world refuses for want of a credential waits for the user, never the model."""

import json
from collections.abc import Awaitable, Callable

from langchain.agents.middleware import AgentMiddleware, AgentState
from langchain.agents.middleware.types import ToolCallRequest
from langchain_core.messages import HumanMessage, ToolMessage
from langgraph.types import Command, interrupt
from pydantic import BaseModel

from vasishta.world.core.refusals import Refusal, Refused

#: The refusals the user fixes on the chat's card; every other one reaches the model as it is.
HELD = frozenset(
    {
        Refusal.AUTH_MISSING,
        Refusal.CREDENTIAL_MISSING,
        Refusal.SIGN_IN_REQUIRED,
        Refusal.CREDENTIAL_EXPIRED,
        Refusal.CREDENTIAL_REJECTED,
    }
)
NOT_RUN = "not run: the user did not connect the service"


class Held(BaseModel):
    """What the held call waits on, as the checkpoint keeps it and the chat streams it."""

    model_config = {"frozen": True}

    service: str
    refusal: Refusal
    message: str


class Reply(BaseModel):
    """What resumes it: the user connected the service or did not, and words typed instead."""

    model_config = {"frozen": True}

    approve: bool
    text: str = ""


def refused(result: ToolMessage | Command[object]) -> Refused | None:
    """The refusal a world tool answered with, or none; a state update or an error is never one."""
    if not isinstance(result, ToolMessage) or result.status == "error":
        return None
    answered = json.loads(str(result.content))
    if not isinstance(answered, dict) or "refusal" not in answered:
        return None
    return Refused(Refusal(answered["refusal"]), str(answered["message"]))


def closed(request: ToolCallRequest, text: str) -> Command[object]:
    """The call answered as not run, and the user's words after it when they typed instead."""
    call = request.tool_call
    answered = ToolMessage(NOT_RUN, tool_call_id=call["id"], name=call["name"])
    typed = [HumanMessage(text)] if text else []
    return Command(update={"messages": [answered, *typed]})


class SignIn(AgentMiddleware[AgentState[None], None, None]):
    """Run the call; a credential refusal holds it until the user acts, then runs it again."""

    async def awrap_tool_call(
        self,
        request: ToolCallRequest,
        handler: Callable[[ToolCallRequest], Awaitable[ToolMessage | Command[object]]],
    ) -> ToolMessage | Command[object]:
        result = await handler(request)
        short = refused(result)
        if short is None or short.refusal not in HELD:
            return result
        service = str(request.tool_call["args"].get("service", ""))
        held = Held(service=service, refusal=short.refusal, message=short.message)
        reply = Reply.model_validate(interrupt(held.model_dump(mode="json")))
        # On resume the node ran again from the top, so the call above was the retry. Each
        # earlier approve was met by a retry that refused again: hold again, with this refusal.
        while reply.approve:
            reply = Reply.model_validate(interrupt(held.model_dump(mode="json")))
        return closed(request, reply.text)
