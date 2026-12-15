"""The signatures as LangChain tools, and the pause before a confirming one."""

from collections.abc import Callable
from dataclasses import dataclass
from uuid import UUID

from langchain.agents.middleware import HumanInTheLoopMiddleware, InterruptOnConfig
from langchain.agents.middleware.human_in_the_loop import ActionRequest
from langchain.agents.middleware.types import ToolCallRequest
from langchain_core.tools import StructuredTool
from langgraph.checkpoint.base import BaseCheckpointSaver
from pydantic import BaseModel, ValidationError
from pydantic_core import to_json

from vasishta.agent.providers.langchain import desktop, process, window
from vasishta.agent.providers.langchain.owner import chat_of, user_of
from vasishta.agent.tools.computer_use import opens
from vasishta.agent.tools.kernel import forget, recall, remember, revise
from vasishta.agent.tools.signature import SIGNATURES, Signature, malformed
from vasishta.host import Connections, Host
from vasishta.world.core.refusals import Refused, envelope
from vasishta.world.protocols.graphql.result import GraphqlResponse
from vasishta.world.protocols.grpc.result import GrpcResponse
from vasishta.world.protocols.rest.result import Response
from vasishta.world.sandbox.run import Run
from vasishta.world.services.search.call import Found

#: What a tool answers: the text the model reads, and for the crossing alone how the call went.
Answered = tuple[str, dict[str, object]]
#: How a call went that answered with neither a status nor an exit code.
ANSWERED = "answered"
#: How a GraphQL call went that came back with errors and no data, whatever its status.
FAILED = "failed"
#: The tools that work on memory; the agent is given them only when memory is on.
MEMORY = (remember.NAME, recall.NAME, revise.NAME, forget.NAME)


def went(result: object) -> str:
    """How a call went, as the log keeps it: a status, an exit code, or that it answered."""
    if isinstance(result, Response):
        return str(result.status)
    if isinstance(result, Run):
        return f"exit {result.exit_code}"
    if isinstance(result, GrpcResponse) and result.status not in {None, "OK"}:
        answered = str(result.status)
    elif isinstance(result, GraphqlResponse) and result.failed:
        answered = FAILED
    else:
        answered = ANSWERED
    return answered


def seen(result: object) -> dict[str, object]:
    """What a search showed, for the crossing to log: query, side, each hit's place, its vector."""
    if not isinstance(result, Found):
        return {}
    places = [
        (one.service, one.key, result.offset + place, one.score)
        for place, one in enumerate(result.hits, 1)
    ]
    return {"query": result.query, "side": result.side, "shown": places, "vector": result.vector}


@dataclass(frozen=True)
class Tool:
    """One signature bound to the host and the connection source; it answers JSON."""

    host: Host
    connections: Connections
    signature: Signature
    #: For a tool whose traits say it offloads; off, a long answer comes back whole.
    offload: bool = True
    #: Whom an app's call runs for; none in the graph, where the turn's config says whose it is.
    user_id: UUID | None = None

    async def invoke(self, **fields: object) -> Answered:
        asked = self.signature.split(fields)
        traits = self.signature.traits
        given: dict[str, object] = (
            {"offload": self.offload} if traits is not None and traits.offloads else {}
        )
        if traits is not None and traits.wakes:
            given["chat"] = chat_of() if self.user_id is None else None
        user = user_of() if self.user_id is None else self.user_id
        try:
            async with self.connections() as connection:
                run = self.signature.run
                result = await run(self.host, connection, user, asked.call, **given)
        except Refused as refused:
            return envelope(refused), {"outcome": str(refused.refusal), "status": None}
        status = result.status if isinstance(result, Response) else None
        how = {"outcome": went(result), "status": status, **seen(result)}
        return to_json(result).decode(), how


@dataclass(frozen=True)
class Pause:
    """Whether one call of a confirming tool asks the user first, by the tool's own traits."""

    signature: Signature
    confirms: Callable[[BaseModel], bool]

    def when(self, request: ToolCallRequest) -> bool:
        """A call that does not fit its shape is the tool's to refuse, not the user's to approve."""
        try:
            asked = self.signature.split(request.tool_call["args"])
        except ValidationError:
            return False
        return self.confirms(asked.call)


def reaches(request: ActionRequest) -> bool:
    """Whether a held call reaches past the chat, by its tool's traits: the desktop asks it."""
    signature = next((one for one in SIGNATURES if one.name == request["name"]), None)
    traits = signature.traits if signature is not None else None
    if signature is None or traits is None or traits.reaches is None:
        return False
    try:
        held = signature.split(request["args"])
    except ValidationError:
        return False
    return traits.reaches(held.call)


def tools(
    host: Host, connections: Connections, saver: BaseCheckpointSaver[str]
) -> list[StructuredTool]:
    """Every signature as a tool over the host, then the window's and the chat tools over the chats.

    Each part is bound only when its switch is on; the chat tools need the window's on too.
    """
    bound = [
        StructuredTool.from_function(
            coroutine=Tool(host, connections, one).invoke,
            name=one.name,
            description=one.description,
            args_schema=one.shape,
            handle_validation_error=malformed,
            response_format="content_and_artifact",
        )
        for one in SIGNATURES
        if host.config.memory or one.name not in MEMORY
    ]
    paged = window.tools(saver) if host.config.window else []
    opened = desktop.tools(host, connections, saver) if host.config.window else []
    chats = process.tools(saver, connections) if host.config.window and host.config.process else []
    return [*bound, *paged, *opened, *chats]


def pauses() -> HumanInTheLoopMiddleware:
    """LangChain's own pause, on every signature whose traits say it confirms, and on open."""
    asked: dict[str, bool | InterruptOnConfig] = {
        one.name: InterruptOnConfig(
            allowed_decisions=["approve", "reject"], when=Pause(one, one.traits.confirms).when
        )
        for one in SIGNATURES
        if one.traits is not None and one.traits.confirms is not None
    }
    asked[opens.NAME] = InterruptOnConfig(
        allowed_decisions=["approve", "reject"], when=desktop.asks
    )
    return HumanInTheLoopMiddleware(interrupt_on=asked)
