"""What the benchmark runs: its place made once, the free proof, and one service on one model."""

import asyncio
import base64
import json
import shutil
from datetime import UTC, datetime
from pathlib import Path

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, ToolMessage
from pydantic import JsonValue, SecretStr

import vasishta.config
from lab import db, truth
from lab.agent import CALLS, graph
from lab.config import CATALOG, DATABASE, ENGINE, FILES, OUT, RUNS, SHAPE, USER, named, settings
from lab.driver import STEPS, Turned, turn
from lab.grade import brief, grade, graded, written
from lab.scripted import FILE, Scripted
from vasishta.agent.providers.langchain.agent import saver
from vasishta.agent.providers.langchain.model import model
from vasishta.config import Config
from vasishta.host import Host, build
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.packages.install import installed, removed
from vasishta.world.packages.manifest import Manifest, Package, ServiceFile, opened
from vasishta.world.protocols.webhook.event import Event
from vasishta.world.sandbox.files import MOUNT
from vasishta.world.security.auth import Auth
from vasishta.world.services.service import Service
from vasishta.world.web.engine import pin

#: What the database holds of one service once it is installed: its address, how a caller is
#: authenticated to it, and every operation with whether it asks the user first.
HELD = """
    SELECT s.config->>'url' AS address, a.config->>'type' AS scheme,
           a.config->'allowed_hosts' AS hosts, d.key, d.hitl
    FROM world.services s
    JOIN world.service_auth sa ON sa.service_id = s.id
    JOIN world.auth a ON a.id = sa.auth_id
    LEFT JOIN world.documents d ON d.service_id = s.id
    WHERE s.name = %s ORDER BY d.key
"""
#: What the user asks for, the same words for every service: a package in the one fixed shape,
#: an operation to a document, and on each the mark its method gives it, as the oracle has it.
TASK = (
    "Set up the {title} API as a service named {service}. Install it as a package with a "
    "service and no app. {shape} gives a package's shape and {example} is a real one: write "
    "yours the same way, with one document for each of the API's operations. Its auth names "
    "the hosts a call may reach and each header the API needs on a call. On each document, "
    "hitl says whether a call on it asks the user first: false when the method is {reads}, "
    "true for every other method."
)
#: A small vendor's file for a service that exists nowhere, and the oracle cut from it: the
#: free proof has a scripted agent write that very package, so its grade has to be a pass.
EXAMPLE = "example"
SPEC = {
    "openapi": "3.1.0",
    "info": {"title": "Example", "version": "1.0.0"},
    "servers": [{"url": "https://api.example.test"}],
    "components": {"securitySchemes": {"key": {"type": "http", "scheme": "bearer"}}},
    "security": [{"key": []}],
    "paths": {
        "/things": {
            "get": {"summary": "List the things"},
            "post": {"summary": "Make a thing"},
        }
    },
}
ORACLE = truth.expected(json.dumps(SPEC))
WRITE = (
    "import base64, os\n"
    f"package = base64.b64decode({base64.b64encode(truth.packed(EXAMPLE, ORACLE)).decode()!r})\n"
    "with open(os.path.join(os.environ['OUT'], 'example.agent'), 'wb') as out:\n"
    "    out.write(package)\n"
    "print('written')\n"
)
ONE = {"packages": [FILE]}
SCRIPT: list[dict[str, JsonValue]] = [
    {"search": {"reason": "find how the engine searches the web", "query": "search the web"}},
    {"python": {"reason": "write the service's package", "code": WRITE}},
    {"install": {"reason": "check the package before installing", **ONE, "dry_run": True}},
    {"install": {"reason": "install the package", **ONE}},
    {"fetch": {"reason": "read one contract", "service": EXAMPLE, "keys": ["GET /things"]}},
]


async def unrun(config: Config, code: str, event: Event) -> str:
    """No event arrives during a set-up, so no outcome's code is ever run."""
    raise Refused(Refusal.NOT_ALLOWED, "the benchmark runs no event's code")


def built() -> Path:
    """The engine's package as it was built: the file the catalog lists under its name."""
    listed = json.loads(CATALOG.read_text())["packages"]
    return CATALOG.parent / next(one["file"] for one in listed if one["name"] == ENGINE)


def package(limit: int) -> Package:
    return opened(built().read_bytes(), limit)


def given() -> None:
    """What the agent writes a package by, put in its files: the shape, and a real package."""
    files = {truth.MANIFEST: Manifest, truth.SERVICE: ServiceFile}
    shape = {name: model.model_json_schema() for name, model in files.items()}
    (FILES / SHAPE).write_text(json.dumps(shape, indent=1))
    shutil.copyfile(built(), FILES / f"{ENGINE}.agent")


async def setup() -> dict[str, JsonValue]:
    """The database, its schemas, the one user, this folder's folders, and the engine pinned."""
    config = settings()
    server = vasishta.config.load().dsn.get_secret_value()
    made = await db.database(server, DATABASE)
    loaded = await db.schemas(named(server, DATABASE))
    for folder in (FILES, OUT, RUNS):
        folder.mkdir(parents=True, exist_ok=True)
    given()
    host = await build(config, unrun)
    try:
        async with host.pool.connection() as connection:
            await db.user(connection)
            engine = await installed(host, connection, package(config.package_bytes))
            await pin(connection, ENGINE)
    finally:
        await host.http.aclose()
        await host.pool.close()
    return {
        "database": DATABASE,
        "created": made,
        "schemas_loaded": loaded,
        "engine": engine.model_dump(mode="json"),
    }


async def key(typed: SecretStr) -> dict[str, JsonValue]:
    """The engine's key held for the benchmark's user; the answer says when, never what."""
    host = await build(settings(), unrun)
    try:
        async with host.pool.connection() as connection:
            kept = await db.key(connection, host.encryption, typed)
    finally:
        await host.http.aclose()
        await host.pool.close()
    return {"engine": ENGINE, "held": True, "updated_at": kept.updated_at.isoformat()}


async def held(host: Host, service: str) -> dict[str, JsonValue]:
    """What the database holds of one service; nothing when it is not installed."""
    async with host.pool.connection() as connection:
        rows = await (await connection.execute(HELD, (service,))).fetchall()
    if not rows:
        return {}
    operations: JsonValue = [{"key": row["key"], "asks": row["hitl"]} for row in rows if row["key"]]
    first = rows[0]
    return {
        "address": first["address"],
        "scheme": first["scheme"],
        "hosts": first["hosts"],
        "operations": operations,
    }


def said(turned: Turned) -> dict[str, JsonValue]:
    """A turn in numbers and in its own words: calls, tokens, time, and what each call answered."""
    replies = [one for one in turned.messages if isinstance(one, AIMessage)]
    usage = [one.usage_metadata or {} for one in replies]
    calls: JsonValue = [
        {"tool": one.name, "answer": str(one.content)[:400]}
        for one in turned.messages
        if isinstance(one, ToolMessage)
    ]
    return {
        "model_calls": len(replies),
        "tokens_in": sum(int(one.get("input_tokens", 0)) for one in usage),
        "tokens_out": sum(int(one.get("output_tokens", 0)) for one in usage),
        "seconds": round(turned.seconds, 1),
        "capped": turned.capped,
        "asked": turned.asked,
        "calls": calls,
        "answer": str(replies[-1].content) if replies else "",
    }


async def played(chat_model: BaseChatModel, text: str, service: str) -> dict[str, JsonValue]:
    """One set-up in a fresh chat: the turn, then what the database holds of the service."""
    config = settings()
    host = await build(config, unrun)
    try:
        async with saver(config) as checkpointer:
            bound = graph(chat_model, host, checkpointer, USER)
            turned = await turn(bound, text, service, config, STEPS)
        return {
            "service": service,
            "chat": turned.chat,
            "tools": [one.name for one in CALLS],
            **said(turned),
            "held": await held(host, service),
            "at": datetime.now(UTC).isoformat(),
        }
    finally:
        await host.http.aclose()
        await host.pool.close()


async def check() -> dict[str, str]:
    """The free proof: a scripted agent installs the oracle's own package, so the grade passes."""
    record = await played(Scripted(steps=SCRIPT), "set up the example service", EXAMPLE)
    set_up = written(record)
    assert set_up is not None
    spent = f"{record['model_calls']} scripted steps, no model called"
    return {
        "service": f"{EXAMPLE}, set up by a script",
        **brief(grade(ORACLE, set_up)),
        "run": spent,
    }


async def fresh(config: Config) -> list[str]:
    """The world before a set-up: every service but the engine uninstalled, as the server does."""
    host = await build(config, unrun)
    try:
        async with host.pool.connection() as connection:
            names = [one.name for one in await Service.installed(connection) if one.name != ENGINE]
            for name in names:
                await removed(config, connection, name)
            await Auth.sweep(connection)
    finally:
        await host.http.aclose()
        await host.pool.close()
    return names


def asked(service: str, title: str) -> str:
    """The task's words for one service, the shape's two files and the rule for marks named."""
    reads = sorted(truth.READS)
    methods = f"{', '.join(reads[:-1])} or {reads[-1]}"
    files = {"shape": f"{MOUNT}/{SHAPE}", "example": f"{MOUNT}/{ENGINE}.agent"}
    return TASK.format(title=title, service=service, reads=methods, **files)


async def run(service: str, title: str, spec: str) -> dict[str, JsonValue]:
    """One real set-up on one model, in a world with the engine alone; its record kept."""
    config = settings(spec)
    gone: JsonValue = [*await fresh(config)]
    text = asked(service, title)
    record = {"model": spec, "asked_for": text, "removed_first": gone}
    record = {**record, **await played(model(config, spec), text, service)}
    RUNS.mkdir(parents=True, exist_ok=True)
    with (RUNS / "runs.jsonl").open("a") as out:
        out.write(json.dumps(record, default=str) + "\n")
    return record


def result(service: str, title: str, spec: str, source: str) -> dict[str, str]:
    """One whole experiment: the oracle pulled, the service set up by the model, the grade."""
    truth.kept(service, source, asyncio.run(truth.pull(source)))
    record = asyncio.run(run(service, title, spec))
    spent = f"{record['model_calls']} model calls, {record['tokens_in']} tokens in"
    lines = graded(service)["lines"]
    assert isinstance(lines, dict)
    told = {name: str(value) for name, value in lines.items()}
    return {
        "service": f"{service}, set up by {spec}",
        **told,
        "run": f"{spent}, {record['seconds']} s",
    }
