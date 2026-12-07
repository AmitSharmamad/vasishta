"""Each user's open desktop: an act sent to the page that listens, its screen waited for."""

import asyncio
import secrets
from dataclasses import dataclass, field
from uuid import UUID

from vasishta.computer_use.call import Act, KeyboardCall, MouseCall, Screen
from vasishta.world.core.refusals import Refusal, Refused

#: An act's id: twelve hex characters, as the agent's other short ids.
ID_BYTES = 6
#: The longest a page is held waiting for an act, in seconds: a server that restarts waits for it.
LISTEN_S = 10
#: The longest an act waits for its screen, in seconds: the page settles within two.
ANSWER_S = 10


@dataclass(frozen=True)
class Desktop:
    #: The page that listens for a user's next act: the last one that asked.
    pages: dict[UUID, asyncio.Future[Act]] = field(default_factory=dict)
    #: A user's act that no page has taken yet.
    untaken: dict[UUID, Act] = field(default_factory=dict)
    #: Who waits for the screen after an act, by whose it is and the act's id.
    screens: dict[tuple[UUID, str], asyncio.Future[Screen]] = field(default_factory=dict)
    #: One act at a time on a user's desktop: the next is read off the screen the last one left.
    turns: dict[UUID, asyncio.Lock] = field(default_factory=dict)

    async def send(self, user_id: UUID, call: MouseCall | KeyboardCall) -> Screen:
        """The screen after the act; an act nothing answers is withdrawn, never landed late."""
        async with self.turns.setdefault(user_id, asyncio.Lock()):
            act = Act(id=secrets.token_hex(ID_BYTES), call=call)
            screen = asyncio.get_running_loop().create_future()
            self.screens[user_id, act.id] = screen
            page = self.pages.pop(user_id, None)
            if page is None or page.done():
                self.untaken[user_id] = act
            else:
                page.set_result(act)
            try:
                return await asyncio.wait_for(screen, ANSWER_S)
            except TimeoutError as error:
                message = "no open desktop answered: ask the user to open their desktop"
                raise Refused(Refusal.UNREACHABLE, message) from error
            finally:
                self.untaken.pop(user_id, None)
                del self.screens[user_id, act.id]

    async def listen(self, user_id: UUID) -> Act | None:
        """The user's next act, or none in time; a page that listened before is told to stop."""
        before = self.pages.pop(user_id, None)
        if before is not None and not before.done():
            before.set_exception(Refused(Refusal.NOT_LIVE, "another page of the desktop listens"))
        if user_id in self.untaken:
            return self.untaken.pop(user_id)
        page = asyncio.get_running_loop().create_future()
        self.pages[user_id] = page
        try:
            return await asyncio.wait_for(page, LISTEN_S)
        except TimeoutError:
            return None

    def answer(self, user_id: UUID, act_id: str, screen: Screen) -> None:
        """The screen handed to the call that waits for it; refused when none does any more."""
        waiting = self.screens.get((user_id, act_id))
        if waiting is None or waiting.done():
            raise Refused(Refusal.NOT_LIVE, f"no call waits for the screen of {act_id}")
        waiting.set_result(screen)
