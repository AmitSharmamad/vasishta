# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""The test apps a task runs on: put back, installed and signed in to, and read after the run.

The apps are in the separate repository `apps`, beside this one; they must be running and packed.
`world.json` holds each one's port and its test sign-in, which guards nothing but made-up data.
"""

import io
import json
import zipfile
from pathlib import Path
from urllib.parse import quote

import httpx
from pydantic import BaseModel, ConfigDict, JsonValue
from shapes import Change, Doc, Happening, Service, State, Step

HERE = Path(__file__).parent
#: The apps' built packages, and the list that names each one's file.
PACKAGES = HERE.parents[1] / "apps" / "dist"
#: Where an app answers, and how far above its port its test controls are.
ADDRESS, CONTROLS = "http://127.0.0.1:{}", 100
#: An app can be slow to put itself back; a connection is not.
WAIT = httpx.Timeout(120, connect=10)
#: What the server is told a package is.
PACKAGE = {"content-type": "application/zip"}


class App(BaseModel):
    """One test app: where it is, and how the run's user is signed in to it."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    port: int
    #: The app whose package this is, when it is installed under another name.
    package: str | None = None
    key: str | None = None
    client: dict[str, str] | None = None
    #: Whether the client gets its token by itself, with no user sent to a page.
    token: bool = False
    #: The tool whose types come only from the app's own file, for an app that has such.
    types: str | None = None
    #: How its webhooks are proven; a package does not carry it.
    webhook: dict[str, JsonValue] | None = None


APPS = {
    name: App.model_validate(one)
    for name, one in json.loads((HERE / "world.json").read_text()).items()
}


def controls(name: str) -> httpx.Client:
    """The test controls of one app."""
    return httpx.Client(base_url=ADDRESS.format(APPS[name].port + CONTROLS), timeout=WAIT)


def tool(http: httpx.Client, step: Step) -> JsonValue:
    """One call made through the server's own route for its tools, and yes said when it asks."""
    call = {"reason": "the benchmark's own set-up", **step.call}
    answer = http.post(f"/tools/{step.tool}", json=call).raise_for_status().json()
    if isinstance(answer, dict) and "pending" in answer:
        path = f"/tools/pending/{answer['pending']}"
        answer = http.post(path, json={"approve": True}).raise_for_status().json()
    result: JsonValue = answer
    outcomes = result if isinstance(result, list) else [result]
    for one in outcomes:
        if isinstance(one, dict) and (one.get("refusal") or one.get("errors")):
            message = f"the set-up's {step.tool} was refused: {one}"
            raise SystemExit(message)
    return result


def packed(name: str) -> bytes:
    """An app's package, under the name it is installed by here."""
    package = APPS[name].package or name
    listed = json.loads((PACKAGES / "catalog.json").read_text())["packages"]
    file = next(one["file"] for one in listed if one["name"] == package)
    if package == name:
        return (PACKAGES / file).read_bytes()
    buffer = io.BytesIO()
    with zipfile.ZipFile(PACKAGES / file) as had, zipfile.ZipFile(buffer, "w") as made:
        for part in had.namelist():
            data: bytes = had.read(part)
            if part == "manifest.json":
                data = json.dumps({**json.loads(data), "name": name}).encode()
            made.writestr(part, data)
    return buffer.getvalue()


def reads(names: list[str]) -> list[Doc]:
    """Every operation that only reads, as each app's own package marks it."""
    found = []
    for name in names:
        with zipfile.ZipFile(io.BytesIO(packed(name))) as archive:
            listed = json.loads(archive.read("service/service.json"))["documents"]
        found += [Doc(service=name, key=one["key"]) for one in listed if not one["hitl"]]
    return found


def stored(http: httpx.Client, name: str, data: bytes, kind: dict[str, str]) -> str:
    """Bytes put in the server's files; the path the server gave them."""
    path: str = http.post("/files", params={"name": name}, content=data, headers=kind).json()[
        "path"
    ]
    return path


def install(owner: httpx.Client, name: str) -> None:
    """One app installed anew, with what its package does not carry."""
    path = stored(owner, f"{name}.agent", packed(name), PACKAGE)
    tool(owner, Step(tool="install", call={"packages": [path]}))
    app = APPS[name]
    if app.types:
        spec = httpx.get(f"{ADDRESS.format(app.port)}/spec.json", timeout=WAIT).raise_for_status()
        file = stored(owner, f"{name}.json", spec.content, {"content-type": "application/json"})
        call: dict[str, JsonValue] = {"tool": app.types, "specs": [{"name": name, "file": file}]}
        tool(owner, Step(tool="update", call=call))
    if app.webhook:
        owner.put(f"/services/{name}/auth/webhook", json=app.webhook).raise_for_status()


def ready(owner: httpx.Client, names: list[str]) -> None:
    """Every test app taken off the server, then the task's own put back and installed."""
    for name in APPS:
        if owner.get(f"/services/{name}").status_code == httpx.codes.OK:
            owner.delete(f"/services/{name}").raise_for_status()
    for name in names:
        with controls(name) as http:
            http.post("/reset").raise_for_status()
        install(owner, name)


def landed(user: httpx.Client, name: str) -> None:
    """What a browser does: to the app's page, which agrees at once, and back with the code."""
    page = user.get(f"/oauth/{name}").headers["location"]
    back = httpx.URL(httpx.get(page, timeout=WAIT).headers["location"])
    user.get("/oauth/callback", params=back.params).raise_for_status()


def signed(user: httpx.Client, name: str) -> None:
    """The run's user signed in to one app with the app's own test sign-in."""
    app = APPS[name]
    value = app.key
    if app.client and app.token:
        form = {"grant_type": "client_credentials", **app.client}
        address = f"{ADDRESS.format(app.port)}/oauth/token"
        value = httpx.post(address, data=form).raise_for_status().json()["access_token"]
    elif app.client:
        user.put(f"/credentials/{name}/app", json=app.client).raise_for_status()
        landed(user, name)
    if value:
        user.put(f"/credentials/{name}", json={"value": value}).raise_for_status()


def changes(names: list[str]) -> dict[str, list[Change]]:
    """What each app holds otherwise than when it was put back; one app's two names are one."""
    held = {}
    for name in names:
        if APPS[name].package is None:
            with controls(name) as http:
                listed = http.get("/changes").raise_for_status().json()["changes"]
            held[name] = [Change.model_validate(one) for one in listed]
    return held


def without(
    now: dict[str, list[Change]], *known: dict[str, list[Change]]
) -> dict[str, list[Change]]:
    """The changes that were not already there at any of these moments."""
    return {
        name: [one for one in made if not any(one in had.get(name, []) for had in known)]
        for name, made in now.items()
    }


def happen(one: Happening) -> None:
    with controls(one.app) as http:
        http.post("/happen", json=one.body).raise_for_status()


def api(user: httpx.Client, document: str) -> JsonValue:
    """The call a document's operation takes; the rest of a document is prose."""
    held = user.get(f"/documents/{quote(document)}").raise_for_status().json()
    call: JsonValue = json.loads(held["content"])["api"]
    return call


def service(user: httpx.Client, name: str) -> Service:
    """One installed service as it stands for the run's user, and the call of each operation."""
    held = user.get(f"/services/{name}").raise_for_status().json()
    auth = user.get(f"/services/{name}/auth/api").raise_for_status().json()
    listed = user.get(f"/services/{name}/documents").raise_for_status().json()
    return Service(
        url=held["config"]["url"],
        auth=auth["config"],
        credential=held["credential"],
        documents={one["key"]: api(user, one["id"]) for one in listed},
    )


def state(user: httpx.Client, name: str | None) -> State:
    """The user's timers and webhooks, and the one service a task updates."""
    there = name and user.get(f"/services/{name}").status_code == httpx.codes.OK
    return State(
        timers=user.get("/timers").raise_for_status().json(),
        webhooks=user.get("/webhooks").raise_for_status().json(),
        services={name: service(user, name)} if name and there else {},
    )
