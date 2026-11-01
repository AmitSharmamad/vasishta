"""The journey: every chat, memory and cited document, and what links them, for one timeline."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from vasishta.agent.http.events import ChatRow
from vasishta.agent.http.threads import serde, threads
from vasishta.agent.http.users import Me, who
from vasishta.agent.providers.langchain.agent import Graph
from vasishta.host import Connections
from vasishta.kernel.citation.log import Click
from vasishta.kernel.memory.call import Kind
from vasishta.kernel.memory.log import Tally
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import bare, short

#: A memory is shown back on the next model call after it is kept, so the chat that first
#: showed it this soon after it was made is the chat that wrote it. Memories do not record
#: their chat yet; this is how the journey finds it until they do.
ECHO = timedelta(seconds=90)
#: A chat's first message names the chat it carries on with, by these words or by its id alone.
CONTINUED = "Continued from chat"


class Kept(BaseModel):
    """A memory as the journey places it: when it was made, and the chat that wrote it, if known."""

    model_config = {"frozen": True}

    id: str
    kind: Kind
    body: str
    created_at: datetime
    written_in: str | None


class Seen(BaseModel):
    """One memory in one chat: how often it was shown there, how often the model named it."""

    model_config = {"frozen": True}

    memory: str
    chat: str
    shown: int
    used: int


class Cite(BaseModel):
    """One document a chat's calls cited, by service and key."""

    model_config = {"frozen": True}

    chat: str
    service: str
    key: str


class Link(BaseModel):
    """One chat's first message naming another chat: carried on from it, or only mentioned."""

    model_config = {"frozen": True}

    source: str
    target: str
    kind: Literal["continued", "mentioned"]


class Story(BaseModel):
    """Everything the timeline draws."""

    model_config = {"frozen": True}

    chats: list[ChatRow]
    memories: list[Kept]
    seen: list[Seen]
    cited: list[Cite]
    links: list[Link]


def written_in(memory: Memory, tallies: list[Tally]) -> str | None:
    """The chat that first showed the memory within the echo of its making."""
    soon = [t for t in tallies if t.memory_id == memory.id and t.first - memory.created_at <= ECHO]
    return min(soon, key=lambda t: t.first).chat_id if soon else None


def named(chat: ChatRow, ids: dict[str, str]) -> Link | None:
    """The other chat this chat's first message names by its id, if any."""
    for word in chat.name.replace(".", " ").replace(",", " ").replace("?", " ").split():
        token = bare(word.lower())
        if token in ids and ids[token] != chat.id:
            kind = "continued" if chat.name.startswith(CONTINUED) else "mentioned"
            return Link(source=ids[token], target=chat.id, kind=kind)
    return None


@dataclass(frozen=True)
class Journey:
    connections: Connections
    graph: Graph

    def routes(self) -> APIRouter:
        """The one timeline, one route."""
        router = APIRouter()
        router.add_api_route("/journey", self.read, methods=["GET"])
        return router

    async def read(self, me: Annotated[Me, Depends(who)]) -> Story:
        """GET /journey: every chat, memory, tally and citation, and the chats' links."""
        async with self.connections() as connection:
            chats = (await threads(connection, serde(self.graph), me.id)).rows
            memories = await Memory.held(connection, me.id)
            tallies = await Tally.of(connection, me.id)
            clicks = await Click.within(connection, [chat.id for chat in chats])
        ids = {short(chat.id): chat.id for chat in chats}
        cited = {(c.chat_id, c.service, c.key) for c in clicks}
        return Story(
            chats=chats,
            memories=[
                Kept(
                    id=short(m.id),
                    kind=m.kind,
                    body=m.body,
                    created_at=m.created_at,
                    written_in=written_in(m, tallies),
                )
                for m in sorted(memories, key=lambda m: m.created_at)
            ],
            seen=[
                Seen(memory=short(t.memory_id), chat=t.chat_id, shown=t.shown, used=t.used)
                for t in tallies
            ],
            cited=[Cite(chat=c, service=s, key=k) for c, s, k in sorted(cited)],
            links=[link for chat in chats if (link := named(chat, ids)) is not None],
        )
