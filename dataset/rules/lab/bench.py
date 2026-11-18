"""Where a move is played: one chat and one user of its own, through the real loop."""

from dataclasses import dataclass

from pydantic import JsonValue

from harness.config import ORACLE, TOKEN, Arm
from harness.run import one_run
from lab.stub import Lab
from vasishta.host import Host

#: The scripted agent, with no memory injected and no judge: no model is called.
ARM = Arm(model=ORACLE, inject=False)


def task(name: str, user: str, steps: list[dict[str, JsonValue]]) -> dict[str, JsonValue]:
    """Steps as the task the scripted agent plays: one chat of one turn, ending in an answer."""
    script: list[JsonValue] = [*steps, {"answer": "Done."}]
    return {"id": name, "family": "rule", "chats": [[{"user": user, "oracle": script}]]}


@dataclass(frozen=True)
class Played:
    """One chat as it ended: the run's record, and what the services received during it."""

    record: dict[str, JsonValue]
    received: list[dict[str, JsonValue]]

    @property
    def token(self) -> str:
        """The credential this run called the services with."""
        return TOKEN.format(run_id=self.record["run_id"])

    def turn(self, chat: int) -> list[dict[str, JsonValue]]:
        """Everything the first turn of one of the run's chats left, in order."""
        events: list[dict[str, JsonValue]] = self.record["_events"][chat]["turns"][0]["events"]
        return events

    @property
    def events(self) -> list[dict[str, JsonValue]]:
        """Everything the one turn of a one-chat run left, in order."""
        return self.turn(0)


@dataclass(frozen=True)
class Bench:
    """What every move is played on: the host, the saver of chats, the lab's services."""

    host: Host
    checkpointer: object
    lab: Lab

    async def run(self, made: dict[str, JsonValue], *, yes: bool = True, arm: Arm = ARM) -> Played:
        """A task's chats played under a fresh user; the user says yes to every pause, or no."""
        mark = len(self.lab.received)
        record = await one_run(
            self.host, self.checkpointer, self.lab, arm, made, "clean", approve=yes
        )
        if record["errors"]:
            raise RuntimeError(str(record["errors"]))
        return Played(record=record, received=self.lab.received[mark:])

    async def play(
        self, name: str, user: str, steps: list[dict[str, JsonValue]], *, yes: bool = True
    ) -> Played:
        """The steps played in one fresh chat of one turn."""
        return await self.run(task(name, user, steps), yes=yes)
