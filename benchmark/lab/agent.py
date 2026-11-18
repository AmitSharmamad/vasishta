"""The world-only agent: a model, the world's fixed calls, and the user's yes where a call asks."""

from dataclasses import replace
from uuid import UUID

from langchain.agents.middleware import HumanInTheLoopMiddleware, InterruptOnConfig
from langchain_core.language_models import BaseChatModel
from langchain_core.tools import StructuredTool
from langgraph.checkpoint.base import BaseCheckpointSaver
from psycopg import AsyncConnection
from pydantic import BaseModel, Field, create_model

from lab.config import INSTRUCTIONS
from vasishta.agent.providers.langchain.agent import Graph, agent
from vasishta.agent.providers.langchain.tools import Pause, Tool
from vasishta.agent.tools.signature import SIGNATURES, Signature, malformed
from vasishta.host import Connections, Host
from vasishta.world.services.search.call import Found, SearchCall
from vasishta.world.services.search.search import rank

#: The two descriptions that speak of citing and of past use, said here for the world alone.
TOLD = {
    "search": (
        "Search the installed services' documentation for what you need, in your own words; hits "
        "rank by meaning. A word that is the name of an installed service scopes the search to "
        "that service and is not searched for; several such words scope to any of them; a "
        "service name alone lists its operations. Name services in `services` to scope "
        "regardless of the words. Quotes, a leading minus or OR make the search literal, "
        'matching words instead of meaning: "exact phrase", -word to exclude, a OR b. Each hit '
        "is one document: its id, the service, its key, what search matched on and a score. The "
        "answer says how many match in all, how many per service, and which services it "
        "searched. Page with offset. Read a hit in full with fetch."
    ),
    "fetch": (
        "Read operations of one installed service in full, by the keys search returned: the "
        "call shape with every parameter and its type."
    ),
}


class Reason(BaseModel):
    """The one line every call carries beside its own fields."""

    reason: str = Field(min_length=1, description="One line on what this call is for.")


async def search[Row](
    host: Host, connection: AsyncConnection[Row], user_id: UUID, call: SearchCall
) -> Found:
    """The world's own ranking, by meaning alone: no log of past use is read."""
    return await rank(host, connection, call)


def plain(one: Signature) -> Signature:
    """A world call as the world takes it: its own fields and a reason, and no citations."""
    shape = create_model(one.call.__name__, __base__=(one.call, Reason))
    run = search if one.name == "search" else one.run
    return replace(one, shape=shape, run=run, description=TOLD.get(one.name, one.description))


#: The fixed set: every call the server declares as the world's, whatever is installed.
CALLS = tuple(plain(one) for one in SIGNATURES if one.traits is not None)


def tools(host: Host, connections: Connections, user_id: UUID) -> list[StructuredTool]:
    """Every call of the fixed set as a tool that runs for the one user."""
    return [
        StructuredTool.from_function(
            coroutine=Tool(host, connections, one, user_id=user_id).invoke,
            name=one.name,
            description=one.description,
            args_schema=one.shape,
            handle_validation_error=malformed,
            response_format="content_and_artifact",
        )
        for one in CALLS
    ]


def gate() -> HumanInTheLoopMiddleware:
    """The user's yes before every call whose own traits say it asks first."""
    asked = {
        one.name: InterruptOnConfig(
            allowed_decisions=["approve", "reject"], when=Pause(one, one.traits.confirms).when
        )
        for one in CALLS
        if one.traits is not None and one.traits.confirms is not None
    }
    return HumanInTheLoopMiddleware(interrupt_on=asked)


def graph(
    model: BaseChatModel, host: Host, checkpointer: BaseCheckpointSaver[str], user_id: UUID
) -> Graph:
    """What a set-up runs on: the model, the fixed calls, the gate and the frozen words."""
    bound = tools(host, host.pool.connection, user_id)
    return agent(model, bound, [gate()], checkpointer, INSTRUCTIONS.read_text())
