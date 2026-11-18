"""The call test: tasks drawn from a vendor's file, run with nothing sent, each call checked."""

import asyncio
import json
import random
from collections import Counter
from dataclasses import dataclass, replace
from urllib.parse import urlsplit

import httpx
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, AnyMessage
from pydantic import BaseModel, JsonValue, ValidationError

from lab.agent import CALLS, graph
from lab.config import RUNS, TRUTH, USER, settings
from lab.driver import turn
from lab.run import said, unrun
from lab.truth import OWN, SPEC, Operation, listed, named, operations
from vasishta.agent.providers.langchain.agent import Graph, saver
from vasishta.agent.providers.langchain.model import model
from vasishta.config import Config
from vasishta.host import Host, build
from vasishta.world.protocols.rest.openapi import body_schema, parse

#: How many operations of a service an agent is asked to call.
COUNT = 10
#: A call task is a search, a read and a call; this cap is about twelve model calls.
STEPS = 40
#: The service named for the user's yes when nothing may be installed: no package has this name.
NOTHING = ""
#: One draw for every model, so each is asked for the same calls.
SEED = 0
#: What the user asks for in a call task: the operation in the vendor's own words, and no more.
ASK = (
    "On the {service} service: {summary}. Make the one call that does it. Where the call needs "
    "a value you were not given, use a made-up one, and do not ask."
)
REST = "rest"
#: What the rest tool takes: a call it refuses for its shape is never sent, so it is not judged.
SHAPE = next(one.shape for one in CALLS if one.name == REST)
#: The two words a schema lists alternatives under.
CHOICES = ("oneOf", "anyOf")


class Task(BaseModel):
    """One call an agent is asked to make: the operation it is for, and the words it is asked in."""

    model_config = {"frozen": True}

    key: str
    text: str


@dataclass(frozen=True)
class Form:
    """One way a body may be shaped: the names it must hold, and the names it may."""

    required: frozenset[str]
    known: frozenset[str]


class Checked(BaseModel):
    """One composed call against the operation it was asked for."""

    model_config = {"frozen": True}

    key: str
    #: The operation the call names, by the vendor's file; none when no call was composed, or
    #: when its method and path fit no operation.
    aimed: str | None
    #: Names the call cannot do without and does not hold, and names the vendor does not have.
    missing: list[str]
    unknown: list[str]

    @property
    def right(self) -> bool:
        """The call is for the operation asked for, holds all it needs and adds nothing."""
        return self.aimed == self.key and not self.missing and not self.unknown


def drawn(service: str, found: dict[str, Operation], count: int) -> list[Task]:
    """A fixed draw of operations whose summary names them alone, each as the task of calling it."""
    told = Counter(str(one.get("summary") or "") for one in found.values())
    plain = sorted(
        key for key, one in found.items() if one.get("summary") and told[str(one["summary"])] == 1
    )
    chosen = random.Random(SEED).sample(plain, min(count, len(plain)))
    return [
        Task(key=key, text=ASK.format(service=service, summary=found[key]["summary"]))
        for key in sorted(chosen)
    ]


def joined(one: Form, other: Form) -> Form:
    return Form(one.required | other.required, one.known | other.known)


def forms(schema: object) -> list[Form]:
    """Every way a schema lets an object be shaped, by the names at its top."""
    if not isinstance(schema, dict):
        return [Form(frozenset(), frozenset())]
    required = frozenset(str(name) for name in listed(schema.get("required")))
    properties = schema.get("properties")
    found = [Form(required, frozenset(properties if isinstance(properties, dict) else ()))]
    for branch in listed(schema.get("allOf")):
        found = [joined(one, other) for one in found for other in forms(branch)]
    either = [
        form for word in CHOICES for choice in listed(schema.get(word)) for form in forms(choice)
    ]
    return [joined(one, other) for one in found for other in either] if either else found


def short(shapes: list[Form], names: set[str]) -> list[str]:
    """What the body still lacks under the shape it comes nearest to."""
    return sorted(min((form.required - names for form in shapes), key=len))


def strangers(schema: object, shapes: list[Form], names: set[str]) -> list[str]:
    """Names no shape of the body has; none when the vendor names none or takes any."""
    known = frozenset().union(*(form.known for form in shapes))
    free = isinstance(schema, dict) and schema.get("additionalProperties") not in (None, False)
    return [] if free or not known else sorted(names - known)


def fits(template: str, endpoint: str) -> bool:
    """A call's path against an operation's: a named part takes anything, the rest is equal."""
    theirs = template.strip("/").split("/")
    ours = endpoint.partition("?")[0].strip("/").split("/")
    same = all("{" in part or part == given for part, given in zip(theirs, ours, strict=False))
    return len(theirs) == len(ours) and same


def aimed(found: dict[str, Operation], method: str, endpoint: str) -> str | None:
    """The operation a method and path name: of those the path fits, the one most spelled out."""
    fitting = [
        key
        for key in found
        if key.partition(" ")[0] == method.upper() and fits(key.partition(" ")[2], endpoint)
    ]
    return max(
        fitting, key=lambda key: sum("{" not in part for part in key.split("/")), default=None
    )


def keys(value: JsonValue) -> set[str]:
    return set(value) if isinstance(value, dict) else set()


def unfilled(call: dict[str, JsonValue]) -> set[str]:
    """Named parts of the call's own path that it gives no value for."""
    parts = str(call.get("endpoint")).partition("?")[0].split("/")
    named_parts = {part[1:-1] for part in parts if part.startswith("{") and part.endswith("}")}
    return named_parts - keys(call.get("path_params"))


def checked(found: dict[str, Operation], key: str, call: dict[str, JsonValue] | None) -> Checked:
    """A composed call against the operation asked for: its aim, what it lacks, what it adds."""
    if call is None:
        return Checked(key=key, aimed=None, missing=[], unknown=[])
    operation = found[key]
    query = keys(call.get("query_params"))
    sent = {name.lower() for name in keys(call.get("headers"))}
    headers = named(operation, "header", needed=True)
    schema = body_schema(operation)
    shapes, names = forms(schema), keys(call.get("body"))
    missing = [
        *sorted(unfilled(call)),
        *sorted(named(operation, "query", needed=True) - query),
        *sorted(name for name in headers if name.lower() not in OWN | sent),
        *short(shapes, names),
    ]
    unknown = [
        *sorted(query - named(operation, "query", needed=False)),
        *strangers(schema, shapes, names),
    ]
    target = aimed(found, str(call.get("method")), str(call.get("endpoint")))
    return Checked(key=key, aimed=target, missing=missing, unknown=unknown)


def taken(args: dict[str, JsonValue]) -> bool:
    """Whether the rest tool takes a call as it was composed."""
    try:
        SHAPE.model_validate(args)
    except ValidationError:
        return False
    return True


def first(messages: list[AnyMessage], service: str) -> dict[str, JsonValue] | None:
    """The first call on the service that the rest tool takes; none when the agent made none."""
    for message in messages:
        for call in message.tool_calls if isinstance(message, AIMessage) else ():
            args: dict[str, JsonValue] = call["args"]
            if call["name"] == REST and args.get("service") == service and taken(args):
                return args
    return None


class Local(httpx.AsyncBaseTransport):
    """Requests to the embedder on this machine pass; every other is answered here, unsent."""

    def __init__(self, embedder: str) -> None:
        self.embedder = embedder
        self.through = httpx.AsyncHTTPTransport()

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        if request.url.host == self.embedder:
            return await self.through.handle_async_request(request)
        return httpx.Response(200, json={})


async def shut(config: Config) -> Host:
    """The host with the web shut: of all it could reach, only the embedder is left."""
    real = await build(config, unrun)
    await real.http.aclose()
    embedder = urlsplit(str(config.embedder.url)).hostname or ""
    return replace(real, http=httpx.AsyncClient(transport=Local(embedder)))


async def composed(
    bound: Graph, config: Config, service: str, found: dict[str, Operation], task: Task
) -> dict[str, JsonValue]:
    """One task as one turn in a fresh chat: the call the agent composed, and its check."""
    turned = await turn(bound, task.text, NOTHING, config, STEPS)
    call = first(turned.messages, service)
    result = checked(found, task.key, call)
    made: dict[str, JsonValue] = {"chat": turned.chat, "call": call}
    judged = {**result.model_dump(), "right": result.right}
    return {"service": service, **task.model_dump(), **made, **judged, **said(turned)}


async def each(
    chat_model: BaseChatModel, spec: str, service: str, found: dict[str, Operation]
) -> list[dict[str, JsonValue]]:
    """Every task of the service's draw in turn, each record kept as soon as it is made."""
    config = settings(spec)
    host = await shut(config)
    records: list[dict[str, JsonValue]] = []
    try:
        async with saver(config) as checkpointer:
            bound = graph(chat_model, host, checkpointer, USER)
            for task in drawn(service, found, COUNT):
                record = await composed(bound, config, service, found, task)
                records.append({"model": spec, **record})
                with (RUNS / "calls.jsonl").open("a") as out:
                    out.write(json.dumps(records[-1], default=str) + "\n")
    finally:
        await host.http.aclose()
        await host.pool.close()
    return records


def run(service: str, spec: str) -> dict[str, JsonValue]:
    """The service's call tasks on one model: each composed call checked and kept; the count."""
    found = operations(parse((TRUTH / service / SPEC).read_text()))
    records = asyncio.run(each(model(settings(spec), spec), spec, service, found))
    wrong: JsonValue = [record["key"] for record in records if not record["right"]]
    return {
        "service": service,
        "model": spec,
        "tasks": len(records),
        "right": len(records) - len(wrong),
        "wrong": wrong,
        "model_calls": sum(int(str(record["model_calls"])) for record in records),
        "tokens_in": sum(int(str(record["tokens_in"])) for record in records),
    }
