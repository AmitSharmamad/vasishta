"""What every tool is to the model: its signature, with the reason every call carries first."""

import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from pydantic import BaseModel, Field, ValidationError, create_model
from pydantic.v1 import ValidationError as ValidationErrorV1

from vasishta.agent.tools.computer_use import keyboard, mouse
from vasishta.agent.tools.kernel import forget, recall, remember, revise
from vasishta.agent.tools.traits import Traits
from vasishta.agent.tools.world import (
    bash,
    fetch,
    graphql,
    grpc,
    install,
    python,
    rest,
    schedule,
    scheduled,
    search,
    uninstall,
    unschedule,
    update,
    web,
    webhook,
)
from vasishta.computer_use.call import KeyboardCall, MouseCall
from vasishta.kernel.citation.call import Cites
from vasishta.kernel.memory.call import ForgetCall, RecallCall, RememberCall, ReviseCall
from vasishta.world.core.refusals import Refusal
from vasishta.world.protocols.graphql.call import GraphqlCall
from vasishta.world.protocols.grpc.call import GrpcCall
from vasishta.world.protocols.rest.call import RestCall
from vasishta.world.protocols.webhook.call import WebhookCall
from vasishta.world.sandbox.run import BashCall, PythonCall
from vasishta.world.services.install import InstallCall
from vasishta.world.services.search.call import FetchCall, SearchCall
from vasishta.world.services.uninstall import UninstallCall
from vasishta.world.services.update import UpdateCall
from vasishta.world.timer.call import ScheduleCall, ScheduledCall, UnscheduleCall
from vasishta.world.web.call import WebCall


class Reason(BaseModel):
    """What every call carries first, whatever the tool: its reason."""

    reason: str = Field(
        min_length=1,
        description="One line, in the user's words, on what this call is for. "
        "It is what stands for the result once the result is folded.",
    )


class Wait(BaseModel):
    """What a call on a tool that lasts may carry: whether its result is waited for."""

    wait: bool = Field(
        default=True,
        description="Leave out to wait for the result, as every call does. Say false only for a "
        "run that will take long while you have other work that does not need its result: the "
        "call answers at once that it is running, and its result reaches you on its own when the "
        "run ends, even after you have answered. Until that result arrives the run is not done.",
    )


@dataclass(frozen=True)
class Asked:
    """One call as it arrived: its reason, the call itself, and the pointers it rests on."""

    reason: str
    call: BaseModel
    #: Whole pointers, as the model wrote them; a kernel tool's call carries none.
    citations: list[str] = field(default_factory=list)
    #: False on a call whose result is not waited for; only a tool that lasts takes it.
    wait: bool = True


@dataclass(frozen=True)
class Signature:
    """One tool as the model sees it, and the call it takes without the reason."""

    name: str
    description: str
    call: type[BaseModel]
    run: Callable[..., Awaitable[object]]
    #: None for a kernel tool: it never crosses the gate.
    traits: Traits | None
    shape: type[BaseModel]

    def split(self, fields: dict[str, object]) -> Asked:
        """What rides with the call taken off it; the call validated as the tool declares it."""
        given = self.shape.model_validate(fields).model_dump()
        reason: str = given.pop("reason")
        citations = [str(one) for one in given.pop("citations", [])]
        wait: bool = given.pop("wait", True)
        return Asked(reason, self.call.model_validate(given), citations, wait)


def malformed(error: ValidationError | ValidationErrorV1) -> str:
    """A call that does not fit its shape, answered as the refusal every other fault is."""
    faults = "; ".join(
        f"{'.'.join(str(part) for part in one['loc'])}: {one['msg']}".removeprefix(": ")
        for one in error.errors()
    )
    return json.dumps({"refusal": Refusal.MALFORMED_CALL, "message": faults})


def signature(
    name: str,
    description: str,
    call: type[BaseModel],
    run: Callable[..., Awaitable[object]],
    traits: Traits | None,
) -> Signature:
    """The shape is the call with the reason first; a world call's carries its citations too.

    A call on a tool that lasts may also say it is not waited for.
    """
    bases: tuple[type[BaseModel], ...] = (call, Reason)
    if traits is not None:
        bases = (call, Wait, Cites, Reason) if traits.lasts else (call, Cites, Reason)
    shape = create_model(call.__name__, __base__=bases)
    return Signature(name, description, call, run, traits, shape)


SIGNATURES = (
    signature(rest.NAME, rest.DESCRIPTION, RestCall, rest.rest, rest.TRAITS),
    signature(grpc.NAME, grpc.DESCRIPTION, GrpcCall, grpc.grpc, grpc.TRAITS),
    signature(graphql.NAME, graphql.DESCRIPTION, GraphqlCall, graphql.graphql, graphql.TRAITS),
    signature(install.NAME, install.DESCRIPTION, InstallCall, install.install, install.TRAITS),
    signature(update.NAME, update.DESCRIPTION, UpdateCall, update.update, update.TRAITS),
    signature(
        uninstall.NAME, uninstall.DESCRIPTION, UninstallCall, uninstall.uninstall, uninstall.TRAITS
    ),
    signature(search.NAME, search.DESCRIPTION, SearchCall, search.search, search.TRAITS),
    signature(fetch.NAME, fetch.DESCRIPTION, FetchCall, fetch.fetch, fetch.TRAITS),
    signature(webhook.NAME, webhook.DESCRIPTION, WebhookCall, webhook.webhook, webhook.TRAITS),
    signature(web.NAME, web.DESCRIPTION, WebCall, web.web, web.TRAITS),
    signature(
        schedule.NAME, schedule.DESCRIPTION, ScheduleCall, schedule.schedule, schedule.TRAITS
    ),
    signature(
        scheduled.NAME, scheduled.DESCRIPTION, ScheduledCall, scheduled.scheduled, scheduled.TRAITS
    ),
    signature(
        unschedule.NAME,
        unschedule.DESCRIPTION,
        UnscheduleCall,
        unschedule.unschedule,
        unschedule.TRAITS,
    ),
    signature(python.NAME, python.DESCRIPTION, PythonCall, python.python, python.TRAITS),
    signature(bash.NAME, bash.DESCRIPTION, BashCall, bash.bash, bash.TRAITS),
    signature(mouse.NAME, mouse.DESCRIPTION, MouseCall, mouse.mouse, mouse.TRAITS),
    signature(
        keyboard.NAME, keyboard.DESCRIPTION, KeyboardCall, keyboard.keyboard, keyboard.TRAITS
    ),
    signature(remember.NAME, remember.DESCRIPTION, RememberCall, remember.remember, None),
    signature(recall.NAME, recall.DESCRIPTION, RecallCall, recall.recall, None),
    signature(revise.NAME, revise.DESCRIPTION, ReviseCall, revise.revise, None),
    signature(forget.NAME, forget.DESCRIPTION, ForgetCall, forget.forget, None),
)
