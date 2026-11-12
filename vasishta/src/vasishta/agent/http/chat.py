"""The chat: a message in, the turn's events out; a decision in, the paused turn resumed."""

from collections.abc import AsyncIterator, Mapping
from dataclasses import dataclass, field
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from langchain.agents.middleware.types import InputAgentState
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage
from langgraph.types import Command, Interrupt

from vasishta.agent.http.events import (
    Answer,
    Ask,
    Carried,
    ChatList,
    Decision,
    Error,
    Event,
    Message,
    Opening,
    Said,
    SignIn,
    Text,
    Thinking,
    ToolCall,
    ToolResult,
    moved,
    thinking,
    usage,
)
from vasishta.agent.http.memories import gated, weighed
from vasishta.agent.http.threads import serde, threads
from vasishta.agent.http.turns import Turns
from vasishta.agent.http.users import Me, who
from vasishta.agent.providers.langchain.agent import Graph
from vasishta.agent.providers.langchain.owner import config_for, owns
from vasishta.agent.providers.langchain.pointers import begun, heard, unstamp, words
from vasishta.agent.providers.langchain.signin import Reply
from vasishta.agent.providers.langchain.window import opened, opening
from vasishta.host import Connections
from vasishta.kernel.citation.judge import Judgment
from vasishta.kernel.memory.log import Log, Weighed
from vasishta.pointers import bare, pointer
from vasishta.world.core.refusals import Refusal, Refused

MODES: list[Literal["updates", "messages", "custom"]] = ["updates", "messages", "custom"]
#: The node whose updates carry what the model said; the pause's node repeats the same message.
MODEL = "model"
#: A page of chats is at most this many.
LIMIT_MOST = 100


def said(data: object) -> list[Event]:
    """One `messages` item: the model's reasoning and its words as they come."""
    chunk = data[0] if isinstance(data, tuple) else None
    if not isinstance(chunk, AIMessage):
        return []
    events: list[Event] = []
    if thought := thinking(chunk):
        events.append(Thinking(content=thought))
    if spoken := words(chunk.content):
        events.append(Text(content=spoken))
    return events


def done(node: str, state: object) -> list[Event]:
    """One node's `updates` item: the model's calls and answer from its node, results from any."""
    events: list[Event] = []
    messages = state.get("messages", []) if isinstance(state, dict) else []
    for message in messages:
        if isinstance(message, AIMessage) and node == MODEL and message.tool_calls:
            events += [
                ToolCall(id=str(call["id"]), name=call["name"], call=call["args"])
                for call in message.tool_calls
            ]
        elif isinstance(message, AIMessage) and node == MODEL and words(message.content):
            events.append(Answer(content=words(message.content)))
        if isinstance(message, AIMessage) and node == MODEL and (counted := usage(message)):
            events.append(counted)
        if isinstance(message, ToolMessage):
            held = message.artifact if isinstance(message.artifact, dict) else {}
            judged = held.get("judgment")
            result = ToolResult(
                id=message.tool_call_id,
                name=str(message.name),
                result=words(message.content),
                judgment=Judgment.model_validate(judged) if isinstance(judged, dict) else None,
            )
            events.append(result)
    return events


def asked(pauses: object) -> list[Event]:
    """The `__interrupt__` item: the confirming calls held, or the service a call waits on."""
    events: list[Event] = []
    for pause in pauses if isinstance(pauses, tuple) else ():
        if "action_requests" in pause.value:
            events += [
                Ask(name=one["name"], call=one["args"], description=one["description"])
                for one in pause.value["action_requests"]
            ]
        else:
            events.append(SignIn.model_validate(pause.value))
    return events


def resumed(body: Message | Decision, pauses: list[Interrupt]) -> Command[object] | None:
    """Every held pause answered, by id when several; none at no pause, or words at a confirm."""
    if not pauses:
        return None
    confirms = [one for one in pauses if "action_requests" in one.value]
    if confirms and not isinstance(body, Decision):
        return None
    reply = (
        Reply(approve=body.approve)
        if isinstance(body, Decision)
        else Reply(approve=False, text=worded(body))
    )
    answers = {
        one.id: decided(body, one.value) if one in confirms else reply.model_dump()
        for one in pauses
    }
    return Command(resume=next(iter(answers.values())) if len(answers) == 1 else answers)


def decided(body: Message | Decision, pause: dict[str, object]) -> dict[str, object]:
    """LangChain's own pause resumes with one decision per call it held."""
    approve = isinstance(body, Decision) and body.approve
    requests = pause["action_requests"]
    count = len(requests) if isinstance(requests, list) else 0
    return {"decisions": [{"type": "approve" if approve else "reject"}] * count}


def worded(message: Message) -> str:
    """The user's message as one text: their words, then the paths of the files they sent."""
    return message.text + "".join(f"\nFile: {path}" for path in message.files)


def replayed(chat_id: str, messages: list[BaseMessage], log: Weighed | None = None) -> list[Event]:
    """A kept chat as events: words, the gate's work before each reply, calls and results."""
    events: list[Event] = []
    for message in messages:
        if isinstance(message, HumanMessage):
            first = opened(unstamp(words(message.content))[1]) if not events else None
            if first is None:
                events.append(Said(content=words(message.content)))
            else:
                chat, brief, rows = first
                carried = [Carried(pointer=a, tool=b, reason=c) for a, b, c in rows]
                events.append(Opening(chat=chat, brief=brief, pointers=carried))
        else:
            events += [*gated(log, message), *done(MODEL, {"messages": [message]})]
    return [*events, *(moved(chat_id, one, asked) for one, asked in begun(messages))]


def folded(mode: str, data: object) -> list[Event]:
    """One item of LangGraph's stream as the events it carries."""
    if mode == "messages":
        return said(data)
    if mode == "custom":
        return weighed(data)
    return [
        event
        for node, state in (data if isinstance(data, dict) else {}).items()
        for event in (asked(state) if node == "__interrupt__" else done(node, state))
    ]


def frame(event: Event) -> str:
    return f"event: {event.kind}\ndata: {event.model_dump_json()}\n\n"


@dataclass(frozen=True)
class Chats:
    connections: Connections
    graph: Graph
    #: The turns now running: a turn is made apart from the response that reads it.
    turns: Turns
    #: The same agent on each model a turn may name; the default rides `graph`.
    graphs: Mapping[str, Graph] = field(default_factory=dict)

    def routes(self) -> APIRouter:
        """The chats, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/chats", self.held, methods=["GET"])
        route("/chats", self.open, methods=["POST"])
        route("/chats/{chat_id}", self.read, methods=["GET"])
        route("/chats/{chat_id}", self.resume, methods=["POST"])
        return router

    def on(self, name: str | None) -> Graph:
        """The graph a turn runs on: the named model's, or the default; an unknown name refuses."""
        if name is None:
            return self.graph
        if name not in self.graphs:
            raise Refused(Refusal.MALFORMED_CALL, f"{name} is not a model this chat can run on")
        return self.graphs[name]

    async def held(
        self,
        me: Annotated[Me, Depends(who)],
        offset: Annotated[int, Query(ge=0)] = 0,
        limit: Annotated[int, Query(ge=1, le=LIMIT_MOST)] = 10,
    ) -> ChatList:
        """GET /chats?offset=&limit=: a page of the user's chats, latest activity first."""
        async with self.connections() as connection:
            page = await threads(connection, serde(self.graph), me.id, offset, limit)
        return ChatList(count=len(page.rows), total=page.total, offset=offset, chats=page.rows)

    async def read(self, chat_id: str, me: Annotated[Me, Depends(who)]) -> list[Event]:
        """GET /chats/{chat_id}: the chat as events and what it waits on, less a running turn."""
        held = await self.graph.aget_state(config_for(chat_id, me.id))
        if not held.values or not owns(me.id, held.metadata):
            raise Refused(Refusal.MALFORMED_CALL, f"no chat {chat_id}")
        pauses = tuple(pause for task in held.tasks for pause in task.interrupts)
        async with self.connections() as connection:
            log = await Log.weighed(connection, chat_id)
        running = self.turns.running.get(chat_id)
        if running is None:
            return [*replayed(chat_id, held.values["messages"], log), *asked(pauses)]
        said: list[Event] = [] if running.said is None else [Said(content=running.said)]
        return [*replayed(chat_id, held.values["messages"][: running.before], log), *said]

    async def open(self, message: Message, me: Annotated[Me, Depends(who)]) -> StreamingResponse:
        """POST /chats: a new chat and its first turn; the chat's id rides the X-Chat header."""
        return self.turn(pointer(), self.payload(message), self.on(message.model), me.id, 0)

    async def resume(
        self, chat_id: str, body: Message | Decision, me: Annotated[Me, Depends(who)]
    ) -> StreamingResponse:
        """POST /chats/{chat_id}: the next message, or what the paused turn waits for."""
        graph = self.on(body.model)
        held = await graph.aget_state(config_for(chat_id, me.id))
        if held.values and not owns(me.id, held.metadata):
            raise Refused(Refusal.MALFORMED_CALL, f"no chat {chat_id}")
        pauses = [pause for task in held.tasks for pause in task.interrupts]
        before = len(held.values.get("messages", []))
        resume = resumed(body, pauses)
        if resume is not None:
            return self.turn(chat_id, resume, graph, me.id, before)
        if isinstance(body, Decision):
            raise Refused(Refusal.NOT_LIVE, "this chat waits on nothing")
        return self.turn(chat_id, self.payload(body), graph, me.id, before)

    def payload(self, message: Message) -> InputAgentState:
        return InputAgentState(messages=[heard(worded(message))])

    def turn(
        self,
        chat_id: str,
        payload: InputAgentState | Command[object],
        graph: Graph,
        user_id: UUID,
        before: int,
    ) -> StreamingResponse:
        first = None if isinstance(payload, Command) else payload["messages"][0]
        said = words(first.content) if isinstance(first, HumanMessage) else None
        events = self.events(chat_id, payload, graph, user_id)
        return self.turns.begin(chat_id, events, before, said)

    async def events(
        self, chat_id: str, payload: InputAgentState | Command[object], graph: Graph, user_id: UUID
    ) -> AsyncIterator[str]:
        """LangGraph's two streams folded into events, one frame each; a failure ends it."""
        config = config_for(chat_id, user_id)
        try:
            async for mode, data in graph.astream(payload, config=config, stream_mode=MODES):
                for event in folded(mode, data):
                    yield frame(event)
            held = await graph.aget_state(config)
            for one, asked_text in begun(held.values.get("messages", [])):
                carried = asked_text if isinstance(payload, dict) else None
                async for line in self.moved_on(graph, chat_id, one, carried, user_id):
                    yield line
        except Exception as error:
            yield frame(Error(message=f"{type(error).__name__}: {error}"))

    async def moved_on(
        self, graph: Graph, chat_id: str, one: dict[str, object], carried: str | None, user_id: UUID
    ) -> AsyncIterator[str]:
        fresh = config_for(bare(str(one["chat"])), user_id)
        first = heard(opening(chat_id, one))
        await graph.aupdate_state(fresh, {"messages": [first]})
        yield frame(moved(chat_id, one, carried))
        if carried is None:
            return
        again = InputAgentState(messages=[heard(carried)])
        async for mode, data in graph.astream(again, config=fresh, stream_mode=MODES):
            for event in folded(mode, data):
                yield frame(event)
        held = await graph.aget_state(fresh)
        for next_one, asked_text in begun(held.values.get("messages", [])):
            again_on = self.moved_on(graph, bare(str(one["chat"])), next_one, asked_text, user_id)
            async for line in again_on:
                yield line
