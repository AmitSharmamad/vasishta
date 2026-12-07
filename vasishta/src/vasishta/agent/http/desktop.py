"""The user's open desktop: it listens for the agent's next act, and answers with the screen."""

from dataclasses import dataclass
from typing import Annotated

from fastapi import APIRouter, Depends

from vasishta.agent.http.users import Me, who
from vasishta.computer_use.call import Act, Screen
from vasishta.host import Host


@dataclass(frozen=True)
class Desktops:
    host: Host

    def routes(self) -> APIRouter:
        """The user's desktop, one line per route."""
        router = APIRouter()
        route = router.add_api_route
        route("/desktop/acts", self.listen, methods=["GET"])
        route("/desktop/acts/{act_id}", self.answer, methods=["POST"])
        return router

    async def listen(self, me: Annotated[Me, Depends(who)]) -> Act | None:
        """GET /desktop/acts: the next act when there is one, or null after a short wait."""
        return await self.host.desktop.listen(me.id)

    async def answer(
        self, act_id: str, screen: Screen, me: Annotated[Me, Depends(who)]
    ) -> dict[str, str]:
        """POST /desktop/acts/{act_id}: the screen after the act, for the call that waits."""
        self.host.desktop.answer(me.id, act_id, screen)
        return {"answered": act_id}
