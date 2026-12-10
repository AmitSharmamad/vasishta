"""The agent's side of ingress: each event an agent outcome hands over goes to its chat."""

import asyncio
from dataclasses import dataclass
from functools import partial
from uuid import UUID

from langchain_core.messages import ToolMessage

from vasishta.agent.http.chat import Chats
from vasishta.agent.http.process import answer
from vasishta.agent.http.turns import WAIT_MOST
from vasishta.agent.providers.langchain.interrupts import arrived
from vasishta.agent.providers.langchain.owner import config_for
from vasishta.agent.providers.langchain.pointers import EVENT, begun, results
from vasishta.host import Connections, Host
from vasishta.pointers import bare, named, short
from vasishta.world.ingress.event import Event
from vasishta.world.ingress.notification import Notification
from vasishta.world.ingress.outcome import Agent
from vasishta.world.protocols.webhook.webhook import Webhook
from vasishta.world.timer.timer import Timer

#: What an event's chat that ended with no answer and waits on no one leaves on the event.
UNANSWERED = "the chat ended with no answer"


@dataclass(frozen=True)
class Ingress:
    host: Host
    connections: Connections
    chats: Chats

    async def listen(self) -> None:
        """Each event handed over, delivered apart from the others, until the queue is shut."""
        while True:
            try:
                event = await self.host.events.get()
            except asyncio.QueueShutDown:
                return
            self.host.later(self.deliver(event))

    async def deliver(self, event: Event) -> None:
        """The event into the chat its outcome reports to, or the one that chat moved on to.

        An event the chat already holds, as one handed over again after a stop, goes in once.
        """
        async with self.connections() as connection:
            if event.timer_id is not None:
                row: Timer | Webhook = await Timer.by_id(connection, event.timer_id)
            else:
                assert event.webhook_id is not None  # an event is a timer's or a webhook's
                row = await Webhook.get(connection, event.webhook_id)
        outcome, chat = row.config.outcome, row.config.chat
        assert isinstance(outcome, Agent)  # only an agent outcome hands an event over
        assert chat is not None  # an agent outcome is set up in a chat, or refused
        graph, turns = self.chats.graph, self.chats.turns
        held = await graph.aget_state(config_for(chat, row.user_id))
        while moved := begun(held.values.get("messages", [])):
            chat = bare(str(moved[-1][0]["chat"]))
            held = await graph.aget_state(config_for(chat, row.user_id))
        if short(event.id) not in dict(results(held.values.get("messages", []))):
            turns.waiting.setdefault(chat, []).append(
                arrived(self.host.config, event, outcome.context)
            )
        await turns.wake(chat, partial(self.chats.events, chat, graph=graph, user_id=row.user_id))
        await self.taken(chat, named(EVENT, short(event.id)))
        await self.tell(event, chat, row.user_id, outcome.context)

    async def taken(self, chat: str, name: str) -> None:
        """Back once no turn of the chat runs and the event waits for none.

        A turn ending with the event waiting begins the next; a stopped one waits on the user.
        """
        turns = self.chats.turns
        while True:
            running = turns.running.get(chat)
            if running is not None:
                await asyncio.wait([running.task])
                continue
            waiting = turns.waiting.get(chat, [])
            if not any(isinstance(m, ToolMessage) and m.tool_call_id == name for m in waiting):
                return
            await turns.began(chat, WAIT_MOST)

    async def tell(self, event: Event, chat: str, user_id: UUID, context: str) -> None:
        """The event ended as the chat left it, and the user told: its answer, or that it waits.

        No answer and no wait fails the event, and the user is told that too.
        """
        held = await self.chats.graph.aget_state(config_for(chat, user_id))
        if short(event.id) not in dict(results(held.values.get("messages", []))):
            return
        waits = any(task.interrupts for task in held.tasks)
        said = f"Waiting for you: {context}" if waits else answer(held)
        async with self.connections() as connection:
            await Notification.write(connection, event.id, said or f"No answer came: {context}")
            if said:
                await event.done(connection)
            else:
                await event.failed(connection, UNANSWERED)
