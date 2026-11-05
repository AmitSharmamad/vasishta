"""One turn as the server runs it, without HTTP: the stream folded into events, every pause
answered, every hand-off followed into the chat it opened."""

from dataclasses import dataclass, field
from uuid import UUID

from langchain.agents.middleware.types import InputAgentState
from langgraph.types import Command, Interrupt

from harness.config import RECURSION
from vasishta.agent.http.chat import MODES, folded
from vasishta.agent.providers.langchain.agent import Graph
from vasishta.agent.providers.langchain.owner import config_for
from vasishta.agent.providers.langchain.pointers import begun, heard
from vasishta.agent.providers.langchain.window import opening
from vasishta.pointers import bare


@dataclass
class Turned:
    """What one turn left: its events, the calls it paused on, the chats it ran in, any failure."""

    events: list[dict[str, object]] = field(default_factory=list)
    asks: list[dict[str, object]] = field(default_factory=list)
    chats: list[str] = field(default_factory=list)
    signin: bool = False
    error: str | None = None


def configured(chat_id: str, user_id: UUID) -> dict[str, object]:
    config = dict(config_for(chat_id, user_id))
    config["recursion_limit"] = RECURSION
    return config


def approving(pauses: list[Interrupt], *, approve: bool) -> Command[object]:
    """The resume the chat would send: one decision per held call, all the same way."""
    word = "approve" if approve else "reject"
    answers = {}
    for pause in pauses:
        requests = pause.value["action_requests"]
        count = len(requests) if isinstance(requests, list) else 0
        answers[pause.id] = {"decisions": [{"type": word}] * count}
    return Command(resume=next(iter(answers.values())) if len(answers) == 1 else answers)


async def streamed(
    graph: Graph, payload: object, config: dict[str, object], turned: Turned
) -> None:
    async for mode, data in graph.astream(payload, config=config, stream_mode=MODES):  # type: ignore[arg-type]
        for event in folded(mode, data):
            turned.events.append(event.model_dump(mode="json"))


async def settled(graph: Graph, config: dict[str, object], turned: Turned, *, approve: bool) -> None:
    """Resume through every pause until the turn ends; a sign-in pause ends it unanswered."""
    while True:
        held = await graph.aget_state(config)  # type: ignore[arg-type]
        pauses = [pause for task in held.tasks for pause in task.interrupts]
        if not pauses:
            return
        if any("action_requests" not in pause.value for pause in pauses):
            turned.signin = True
            return
        for pause in pauses:
            turned.asks.extend(pause.value["action_requests"])
        await streamed(graph, approving(pauses, approve=approve), config, turned)


async def moved_on(
    graph: Graph,
    chat_id: str,
    one: dict[str, object],
    carried: str | None,
    user_id: UUID,
    turned: Turned,
    *,
    approve: bool,
) -> None:
    """The hand-off: the new chat opened with its first line, the user's message sent there."""
    fresh_id = bare(str(one["chat"]))
    fresh = configured(fresh_id, user_id)
    await graph.aupdate_state(fresh, {"messages": [heard(opening(chat_id, one))]})  # type: ignore[arg-type]
    turned.chats.append(fresh_id)
    turned.events.append({"kind": "continued", "chat": fresh_id, "brief": one.get("brief")})
    if carried is None:
        return
    await streamed(graph, InputAgentState(messages=[heard(carried)]), fresh, turned)
    await settled(graph, fresh, turned, approve=approve)
    held = await graph.aget_state(fresh)  # type: ignore[arg-type]
    for next_one, asked in begun(held.values.get("messages", [])):
        await moved_on(graph, fresh_id, next_one, asked, user_id, turned, approve=approve)


async def turn(graph: Graph, chat_id: str, user_id: UUID, text: str, *, approve: bool = True) -> Turned:
    """The user's words in, the turn run to its end, pauses approved, hand-offs followed."""
    turned = Turned(chats=[chat_id])
    config = configured(chat_id, user_id)
    try:
        await streamed(graph, InputAgentState(messages=[heard(text)]), config, turned)
        await settled(graph, config, turned, approve=approve)
        held = await graph.aget_state(config)  # type: ignore[arg-type]
        for one, asked in begun(held.values.get("messages", [])):
            await moved_on(graph, chat_id, one, asked, user_id, turned, approve=approve)
    except Exception as error:  # noqa: BLE001 -- whatever a turn raises is the run's record
        turned.error = f"{type(error).__name__}: {error}"
    return turned
