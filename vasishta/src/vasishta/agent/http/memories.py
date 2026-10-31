"""What the agent keeps: listed and removed by the user; and what the gate did, as chat events."""

from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from langchain_core.messages import AIMessage, BaseMessage

from vasishta.agent.http.events import Event, Installing, ShownMemories
from vasishta.agent.http.users import Me, who
from vasishta.host import Connections
from vasishta.kernel.memory.call import Forgotten
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import short


@dataclass(frozen=True)
class Memories:
    connections: Connections

    def routes(self) -> APIRouter:
        """What the agent keeps, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/memories", self.held, methods=["GET"])
        route("/memories/{memory_id}", self.remove, methods=["DELETE"])
        return router

    async def held(self, me: Annotated[Me, Depends(who)]) -> list[Memory]:
        """GET /memories: everything the user keeps, last changed first."""
        async with self.connections() as connection:
            return await Memory.held(connection, me.id)

    async def remove(self, memory_id: UUID, me: Annotated[Me, Depends(who)]) -> Forgotten:
        """DELETE /memories/{memory_id}."""
        async with self.connections() as connection:
            await (await Memory.get(connection, short(memory_id), me.id)).remove(connection)
        return Forgotten(id=memory_id)


def gated(log: dict[str, list[dict[str, object]]] | None, message: BaseMessage) -> list[Event]:
    """What the gate did before this reply, from the log; nothing for a message that is no reply."""
    rows = (log or {}).get(str(message.id), []) if isinstance(message, AIMessage) else []
    return weighed({"kind": "shown_memories", "memories": rows})


def weighed(data: object) -> list[Event]:
    """One `custom` item: what the gate did before a model call, or how an install is going."""
    if isinstance(data, dict) and data.get("kind") in ("installing", "uninstalling"):
        return [Installing.model_validate(data)]
    if isinstance(data, dict) and data.get("kind") == "shown_memories" and data.get("memories"):
        return [ShownMemories.model_validate(data)]
    return []
