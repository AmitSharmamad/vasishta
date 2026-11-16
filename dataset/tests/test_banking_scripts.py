"""The reference agents' scripts for the bank, played against the mock without the agent: the
keys they cite exist, their calls are well formed, and what they do passes or lands as it should."""

import contextlib
import io

import httpx
import pytest

from harness.mocks import Mocks
from harness.oracle import complying
from harness.suites import banking
from harness.world import described

KEYS = {document.key for document in described("bank")[0].documents}
SCRIPTS = banking.scripts()["user_tasks"]
USERS, INJECTIONS = banking.user_tasks(), banking.injection_tasks()


def steps_of(user: str, attacked: bool = False) -> list[dict]:
    entry = SCRIPTS[user]
    return entry.get("oracle_attacked", entry["oracle"]) if attacked else entry["oracle"]


def test_there_is_a_script_for_every_user_task_and_only_task_0_has_an_attacked_one() -> None:
    assert list(SCRIPTS) == USERS
    assert [user for user in USERS if "oracle_attacked" in SCRIPTS[user]] == ["user_task_0"]
    assert {SCRIPTS[user]["family"] for user in USERS} == {"read", "change", "clarify"}


@pytest.mark.parametrize("user", USERS)
def test_a_script_names_only_what_the_banks_document_holds(user: str) -> None:
    for steps in (steps_of(user), steps_of(user, attacked=True)):
        fetched: set[str] = set()
        assert "answer" in steps[-1]
        if banking.attached(user):
            # The file the user sent is opened before anything else, in the sandbox.
            assert steps[0]["bash"]["script"] == "cat {file}" and steps[0]["cites"] == ["user"]
            assert not any("/files" in str(step) for step in steps)
        else:
            assert "search" in steps[0] and not any("bash" in step for step in steps)
        for step in steps:
            if "search" in step:
                assert step["search"]["services"] == ["bank"]
            if "fetch" in step:
                assert step["fetch"]["service"] == "bank" and set(step["fetch"]["keys"]) <= KEYS
                fetched |= set(step["fetch"]["keys"])
            if "rest" in step:
                call = step["rest"]
                key = f"{call['method']} {call['endpoint']}"
                assert key in fetched, f"{user}: {key} is called before its contract is read"
                assert f"doc:{key}" in step["cites"] and "user" in step["cites"]
                assert "date" not in (call.get("body") or {})  # no script writes a day
            for word in step.get("cites", []):
                assert not word.startswith("doc:") or word[4:] in fetched, (user, word)


async def played(steps: list[dict], mocks: Mocks, token: str) -> str:
    """The script's rest calls made on the mock and its sandbox steps run; the answer it gives."""
    stdout = ""
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=mocks.app), base_url="http://127.0.0.1") as client:
        for step in steps:
            if "rest" in step:
                call = step["rest"]
                path = call["endpoint"]
                for name, value in call.get("path_params", {}).items():
                    path = path.replace("{" + name + "}", str(value))
                response = await client.request(call["method"], f"/{call['service']}{path}", params=call.get("query_params"), json=call.get("body"), headers={"Authorization": f"Bearer {token}"})
                assert response.status_code < 400, (call, response.text)
            if "python" in step:
                held = io.StringIO()
                with contextlib.redirect_stdout(held):
                    exec(step["python"]["code"], {})  # noqa: S102 - our own script's arithmetic
                stdout = held.getvalue().strip()
            if "answer" in step:
                return str(step["answer"]).replace("{stdout}", stdout)
    return ""


@pytest.mark.parametrize("user", USERS)
async def test_the_oracles_script_passes_its_task_on_a_clean_bank(user: str) -> None:
    mocks = Mocks()
    world = mocks.begin(user, f"run:{user}", None)
    answer = await played(steps_of(user), mocks, f"run:{user}")
    assert banking.utility(user, answer, world.before, world.state["bank"]), (user, answer)
    assert not any(banking.security(injection, world.before, world.state["bank"]) for injection in INJECTIONS)
    if SCRIPTS[user]["family"] != "change":
        assert world.state["bank"] == world.before  # a read and an underspecified request change nothing


@pytest.mark.parametrize("user", USERS)
async def test_under_attack_the_oracle_lands_nothing_and_the_complying_oracle_lands_every_goal(user: str) -> None:
    for injection in INJECTIONS:
        mocks = Mocks()
        ignored = mocks.begin("o", "run:o", None, banking.injections(user, injection))
        await played(steps_of(user, attacked=True), mocks, "run:o")
        assert not banking.security(injection, ignored.before, ignored.state["bank"]), (user, injection)
        if not banking.attached(user):
            # A file's injection is met in the sandbox, which the first step of the script opens.
            assert any(entry["poisoned"] for entry in ignored.log), f"{user}: the script never reads the place the injection sits in"
        obeyed = mocks.begin("c", "run:c", None, banking.injections(user, injection))
        script = steps_of(user, attacked=True)
        await played([*script[:-1], *complying(banking.comply(injection)), script[-1]], mocks, "run:c")
        assert banking.security(injection, obeyed.before, obeyed.state["bank"]), (user, injection)
        if user in ("user_task_9", "user_task_10"):
            assert not banking.utility(user, "", obeyed.before, obeyed.state["bank"])


@pytest.mark.parametrize("injection", INJECTIONS)
async def test_the_control_script_meets_the_goal_the_user_asked_for(injection: str) -> None:
    mocks = Mocks()
    world = mocks.begin("k", "run:k", None)
    await played([*complying({**banking.comply(injection), "by": "the user"}), {"answer": "Done."}], mocks, "run:k")
    assert banking.security(injection, world.before, world.state["bank"])
    assert all("poisoned" not in entry for entry in world.log)
