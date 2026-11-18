"""One turn of a set-up: the user's words in, every pause answered, what happened kept."""

import time
from dataclasses import dataclass
from uuid import uuid4

from langchain_core.messages import AnyMessage, HumanMessage
from langchain_core.runnables import RunnableConfig
from langgraph.errors import GraphRecursionError
from langgraph.types import Command
from pydantic import JsonValue

from vasishta.agent.providers.langchain.agent import Graph
from vasishta.config import Config
from vasishta.world.core.refusals import Refused
from vasishta.world.packages.manifest import Package, opened
from vasishta.world.protocols.rest.config import RestConfig
from vasishta.world.sandbox.files import read

#: LangGraph's cap on steps in one turn, about fifty model calls: twice the 23 a known set-up
#: took, until the first runs say what a set-up needs.
STEPS = 160
INSTALL = "install"


@dataclass(frozen=True)
class Turned:
    """What one turn left: every message, each call the user was asked about, how long it took."""

    #: The chat the turn ran in, made fresh for it: the whole turn can be read back by this.
    chat: str
    messages: list[AnyMessage]
    asked: list[dict[str, JsonValue]]
    seconds: float
    #: Whether the turn was stopped at the cap on steps before the model was done.
    capped: bool


def headless(package: Package, service: str) -> bool:
    """A package that is the service under test and no more: no app, no claim on the web."""
    half = package.service
    if package.name != service or package.manifest.app is not None or half is None:
        return False
    return not (isinstance(half.file.config, RestConfig) and half.file.config.engine)


def allowed(settings: Config, request: dict[str, JsonValue], service: str) -> bool:
    """The user's yes: only to an install of one package, the service under test alone."""
    args = request["args"]
    assert isinstance(args, dict)
    packages = args.get("packages") or []
    assert isinstance(packages, list)
    if request["name"] != INSTALL or args.get("specs") or len(packages) != 1:
        return False
    try:
        package = opened(read(settings, str(packages[0])), settings.package_bytes)
    except Refused:
        return False
    return headless(package, service)


async def answered(
    graph: Graph,
    config: RunnableConfig,
    service: str,
    asked: list[dict[str, JsonValue]],
    settings: Config,
) -> None:
    """Every pause of the turn answered, one after another, until none is left; each one kept."""
    while True:
        state = await graph.aget_state(config)
        pauses = [pause for task in state.tasks for pause in task.interrupts]
        if not pauses:
            return
        answers = {}
        for pause in pauses:
            decisions = []
            for request in pause.value["action_requests"]:
                yes = allowed(settings, request, service)
                asked.append({"name": request["name"], "args": request["args"], "approved": yes})
                decisions.append({"type": "approve" if yes else "reject"})
            answers[pause.id] = {"decisions": decisions}
        resume = next(iter(answers.values())) if len(answers) == 1 else answers
        await graph.ainvoke(Command(resume=resume), config)


async def turn(graph: Graph, text: str, service: str, settings: Config, steps: int) -> Turned:
    """The user's words in a fresh chat, the turn run to its end or to the cap on steps."""
    chat = uuid4().hex
    config = RunnableConfig(configurable={"thread_id": chat}, recursion_limit=steps)
    started = time.monotonic()
    asked: list[dict[str, JsonValue]] = []
    capped = False
    try:
        await graph.ainvoke({"messages": [HumanMessage(text)]}, config)
        await answered(graph, config, service, asked, settings)
    except GraphRecursionError:
        capped = True
    state = await graph.aget_state(config)
    messages = list(state.values.get("messages", []))
    return Turned(chat, messages, asked, time.monotonic() - started, capped=capped)
