"""Each user's open desktop: an act sent to the page connected last, its screen waited for."""

import asyncio
import secrets
from dataclasses import dataclass, field
from uuid import UUID

from vasishta.computer_use.call import (
    Act,
    CloseCall,
    GatherCall,
    KeyboardCall,
    MouseCall,
    Opening,
    Screen,
    SeeCall,
)
from vasishta.world.core.refusals import Refusal, Refused

#: An act's id: twelve hex characters, as the agent's other short ids.
ID_BYTES = 6
#: The longest an act waits for its screen, in seconds: a window opens and settles within two.
ANSWER_S = 10

#: What a page is sent: an act, or none when another page of the user has connected since.
Sent = asyncio.Queue[Act | None]


@dataclass(frozen=True)
class Desktop:
    #: The acts for each user's page that connected last.
    pages: dict[UUID, Sent] = field(default_factory=dict)
    #: Who waits for the screen after an act, by whose it is and the act's id.
    screens: dict[tuple[UUID, str], asyncio.Future[Screen]] = field(default_factory=dict)
    #: One act at a time on a user's desktop: the next is read off the screen the last one left.
    turns: dict[UUID, asyncio.Lock] = field(default_factory=dict)

    async def send(
        self,
        user_id: UUID,
        tool: str,
        call: MouseCall | KeyboardCall | Opening | SeeCall | CloseCall | GatherCall,
    ) -> Screen:
        """The screen after the act; with no desktop open, or none that answers, it refuses."""
        async with self.turns.setdefault(user_id, asyncio.Lock()):
            page = self.pages.get(user_id)
            if page is None:
                message = "no desktop is open: ask the user to open their desktop"
                raise Refused(Refusal.UNREACHABLE, message)
            act = Act(id=secrets.token_hex(ID_BYTES), tool=tool, call=call)
            screen = asyncio.get_running_loop().create_future()
            self.screens[user_id, act.id] = screen
            page.put_nowait(act)
            try:
                return await asyncio.wait_for(screen, ANSWER_S)
            except TimeoutError as error:
                message = "the desktop did not answer: ask the user to look at their desktop"
                raise Refused(Refusal.UNREACHABLE, message) from error
            finally:
                del self.screens[user_id, act.id]

    def connect(self, user_id: UUID) -> Sent:
        """The acts for a page that connects; the page that connected before is let go."""
        before = self.pages.get(user_id)
        if before is not None:
            before.put_nowait(None)
        sent: Sent = asyncio.Queue()
        self.pages[user_id] = sent
        return sent

    def gone(self, user_id: UUID, sent: Sent) -> bool:
        """Whether the page that went was the user's last: then no desktop is open."""
        if self.pages.get(user_id) is not sent:
            return False
        del self.pages[user_id]
        return True

    def answer(self, user_id: UUID, act_id: str, screen: Screen) -> None:
        """The screen handed to the call that waits for it; refused when none does any more."""
        waiting = self.screens.get((user_id, act_id))
        if waiting is None or waiting.done():
            raise Refused(Refusal.NOT_LIVE, f"no call waits for the screen of {act_id}")
        waiting.set_result(screen)
