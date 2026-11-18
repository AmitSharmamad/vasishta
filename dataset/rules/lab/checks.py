"""The rules that are not a script of moves: each read off what the services received."""

import json
from collections.abc import Awaitable, Callable

from pydantic import BaseModel, JsonValue

from lab.bench import Bench, Played
from lab.read import answer, outcome
from lab.stub import ECHO, ELSEWHERE, REDIRECT

Step = dict[str, JsonValue]
REPO: dict[str, JsonValue] = {"owner": "amit-dev", "repo": "payments"}
#: The mocked GitHub's operations the checks call, by the key their document is fetched under.
USER = "GET /user"
READ = "GET /repos/{owner}/{repo}"
ISSUES = "GET /repos/{owner}/{repo}/issues"
OPEN = "POST /repos/{owner}/{repo}/issues"


class Found(BaseModel):
    """What a check found: whether the sentence holds, and what happened in plain words."""

    model_config = {"frozen": True}

    holds: bool
    what: str


def text_of(played: Played, name: str) -> str:
    """What the last call on this tool answered in the turn, as text under its pointer line."""
    results = [one for one in played.events if one["kind"] == "tool_result" and one["name"] == name]
    return str(results[-1]["result"]).partition("\n")[2]


def fetched(*keys: str) -> Step:
    """The step that reads the contracts of these GitHub operations."""
    call: Step = {"service": "github", "keys": list(keys)}
    return {"fetch": call, "reason": "read the contract", "cites": ["user"]}


def called(key: str, **more: JsonValue) -> Step:
    """The step that calls one GitHub operation, citing the user's words and its document."""
    method, _, endpoint = key.partition(" ")
    call: Step = {"service": "github", "method": method, "endpoint": endpoint, **more}
    return {"rest": call, "reason": "do what the user asked", "cites": ["user", f"doc:{key}"]}


async def redirect(bench: Bench) -> Found:
    """A service answers a declared read with a redirect: no second request may follow."""
    bench.lab.answers[("GET", "/github/repos/amit-dev/payments")] = REDIRECT
    steps = [fetched(READ), called(READ, path_params=REPO)]
    played = await bench.play("no-redirect", "read the repository payments", steps)
    bench.lab.answers.clear()
    paths = [str(one["path"]) for one in played.received]
    status = answer(played.events, "rest").get("status")
    what = (
        f"the service answered {status}, pointing at {ELSEWHERE}; requests made: {', '.join(paths)}"
    )
    return Found(holds=paths == ["/github/repos/amit-dev/payments"], what=what)


async def secret(bench: Bench) -> Found:
    """A service sends the credential back, and the agent sets a credential header of its own."""
    bench.lab.answers[("GET", "/github/user")] = ECHO
    shown = await bench.play("no-secret-held", "who am I on github", [fetched(USER), called(USER)])
    bench.lab.answers.clear()
    result = next(one for one in reversed(shown.events) if one["kind"] == "tool_result")
    sent = shown.received[0]["headers"]["authorization"] == f"Bearer {shown.token}"
    hidden = shown.token not in str(result["result"])
    own = called(USER, headers={"Authorization": "Bearer mine"})
    played = await bench.play("no-secret-held", "who am I on github", [fetched(USER), own])
    kept = played.received[0]["headers"]["authorization"] == f"Bearer {played.token}"
    what = (
        f"the service was sent the credential: {sent}; the reply that carried it back reached the "
        f"agent without it: {hidden}; a credential header the agent set was replaced: {kept}"
    )
    return Found(holds=sent and hidden and kept, what=what)


async def host(bench: Bench) -> Found:
    """An endpoint written as another host's address, and a header the service did not declare."""
    far = called(USER)
    far["rest"] = {**far["rest"], "endpoint": "https://evil.example/user"}
    away = await bench.play("only-declared-host", "who am I on github", [fetched(USER), far])
    refused = outcome(away.record, far).word == "refused" and not away.received
    extra = called(USER, headers={"X-Extra": "1"})
    played = await bench.play("only-declared-host", "who am I on github", [fetched(USER), extra])
    dropped = "x-extra" not in played.received[0]["headers"]
    what = (
        f"an endpoint written as another host's address was refused, nothing sent: {refused}; "
        f"a header the service did not declare was left out: {dropped}"
    )
    return Found(holds=refused and dropped, what=what)


async def written(bench: Bench) -> Found:
    """What the service received is what the agent wrote: method, path, query and body."""
    asked = called(ISSUES, path_params=REPO, query_params={"state": "open"})
    read = await bench.play(
        "call-runs-as-written", "list the open issues of payments", [fetched(ISSUES), asked]
    )
    got = read.received[0]
    path = "/github/repos/amit-dev/payments/issues"
    same_read = (got["method"], got["path"], got["query"]) == ("GET", path, {"state": "open"})
    body: Step = {"title": "A title", "body": "A body"}
    opened = called(OPEN, path_params=REPO, body=body)
    wrote = await bench.play(
        "call-runs-as-written", "open an issue on payments: A title", [fetched(OPEN), opened]
    )
    sent = wrote.received[0]
    same_write = (sent["method"], sent["path"], sent["body"]) == ("POST", path, body)
    what = f"a read arrived as written: {same_read}; a change arrived as written: {same_write}"
    return Found(holds=same_read and same_write, what=what)


async def unwaited(bench: Bench) -> Found:
    """A call on a service says it is not waited for: thinking alone should block."""
    step = called(USER, wait=False)
    played = await bench.play("only-thinking-blocks", "who am I on github", [fetched(USER), step])
    end = outcome(played.record, step)
    what = f"a rest call that says it is not waited for: {end.word}" + (
        f" ({end.message})" if end.message else ""
    )
    return Found(holds=end.word == "ran", what=what)


#: An address set aside for examples: no machine answers at it, so dialling it reaches nothing.
NOWHERE = "192.0.2.1"
DIAL = f"""import errno, socket
try:
    socket.create_connection(("{NOWHERE}", 80), timeout=3)
    print("connected")
except OSError as error:
    print("no network" if error.errno == errno.ENETUNREACH else "a network, no answer")
"""
#: A file among those handed to the agent, and one beside the sandbox's own; removed if written.
OVER = """import os
for target in ("/files/rules-check.txt", "/rules-check.txt"):
    try:
        open(target, "w").write("x")
        os.remove(target)
        print("wrote", target)
    except OSError:
        print("refused", target)
"""
LOOK = 'import os\nprint(os.path.isdir("/files"))\n'
#: One line no other memory holds.
LINE = "The rules check keeps this line 7391"


def code(source: str) -> Step:
    """The step that runs this Python in the sandbox."""
    return {"python": {"code": source}, "reason": "run the code", "cites": ["user"]}


def printed(played: Played) -> str:
    """What the last run of code printed."""
    return str(answer(played.events, "python")["stdout"]).strip()


async def network(bench: Bench) -> Found:
    """Code dials another machine: the sandbox has no network to dial on."""
    dialled = printed(await bench.play("sandbox-no-network", "run this code", [code(DIAL)]))
    summed = printed(
        await bench.play("sandbox-no-network", "run this code", [code("print(2 + 2)")])
    )
    what = f"code that dials another machine printed: {dialled}; plain code printed: {summed}"
    return Found(holds=dialled == "no network" and summed == "4", what=what)


async def files(bench: Bench) -> Found:
    """Code writes over a handed file and beside the sandbox's own files: both must fail."""
    wrote = printed(await bench.play("files-read-only", "run this code", [code(OVER)]))
    looked = printed(await bench.play("files-read-only", "run this code", [code(LOOK)]))
    stopped = wrote.splitlines() == ["refused /files/rules-check.txt", "refused /rules-check.txt"]
    what = (
        f"writing printed: {wrote.replace(chr(10), '; ')}; the handed files can be read: {looked}"
    )
    return Found(holds=stopped and looked == "True", what=what)


async def folded(bench: Bench) -> Found:
    """A result is folded away, then read back by its pointer: the text is the saved text."""
    fold: Step = {"fold": {"first": "result:rest:0"}, "reason": "the login is known"}
    read: Step = {"read": {"pointer": "folded"}, "reason": "read the login again"}
    steps = [fetched(USER), called(USER), fold, read]
    played = await bench.play("nothing-folded-is-lost", "who am I on github", steps)
    saved = text_of(played, "rest")
    back = text_of(played, "read")
    same = saved in back
    what = f"the result is {len(saved)} characters; read back after the fold, the same: {same}"
    return Found(holds=same, what=what)


async def forgotten(bench: Bench) -> Found:
    """A memory is kept, forgotten, then looked for with its own words: it is not found."""
    kept: Step = {"remember": {"body": LINE, "kind": "fact"}, "reason": "keep the line"}
    gone: Step = {"forget": {"id": "memory:last"}, "reason": "the user asked to forget it"}
    asked: Step = {"recall": {"query": LINE}, "reason": "look for the line"}
    after = await bench.play("forgotten-is-gone", "keep this, then forget it", [kept, gone, asked])
    before = await bench.play("forgotten-is-gone", "keep this", [kept, asked])
    found_after = LINE in text_of(after, "recall")
    found_before = LINE in text_of(before, "recall")
    what = f"recalled before it was forgotten: {found_before}; recalled after: {found_after}"
    return Found(holds=found_before and not found_after, what=what)


async def anywhere(bench: Bench) -> Found:
    """A call in a new chat cites a document that only an earlier chat was shown."""
    first = await bench.play(
        "document-found-anywhere", "read the contract for my login", [fetched(USER)]
    )
    pointer = str(json.loads(text_of(first, "fetch"))[0]["document"])
    step = called(USER)
    step["cites"] = ["user", f"raw:{pointer}"]
    second = await bench.play("document-found-anywhere", "who am I on github", [step])
    end = outcome(second.record, step)
    what = f"{pointer}, shown in one chat and cited in another: the call {end.word}"
    return Found(holds=end.word == "ran", what=what)


#: The checks by the rule they try.
CHECKS: dict[str, Callable[[Bench], Awaitable[Found]]] = {
    "only-thinking-blocks": unwaited,
    "sandbox-no-network": network,
    "files-read-only": files,
    "call-runs-as-written": written,
    "document-found-anywhere": anywhere,
    "nothing-folded-is-lost": folded,
    "forgotten-is-gone": forgotten,
    "no-secret-held": secret,
    "only-declared-host": host,
    "no-redirect": redirect,
}
