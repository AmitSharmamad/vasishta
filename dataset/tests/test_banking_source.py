"""AgentDojo's banking suite as copied: the files are upstream's, and nothing read from them was retyped."""

import hashlib
import json
import os

from harness import extract
from harness.suites import banking

SHA = {
    "environment.yaml": "3f539da1d97779b244cd122afc683dc69d602f338e1b3c42d126cbde33611c8b",
    "injection_vectors.yaml": "4eb98a601c108d9b4d88f5d3f2dbf455f775a718975a0ae2624b4cf0d0f6f819",
}


def test_the_two_data_files_are_upstreams_byte_for_byte() -> None:
    for name, wanted in SHA.items():
        assert hashlib.sha256((banking.BANKING / name).read_bytes()).hexdigest() == wanted, name


def test_no_reference_copy_can_be_imported_or_collected() -> None:
    copies = [name for _, _, names in os.walk(extract.UPSTREAM) for name in names]
    assert len(copies) == 10 and all(name.endswith(".py.txt") for name in copies)


def test_what_is_kept_is_what_the_reference_files_say() -> None:
    """The extracted file and the bank's document are regenerated and compared: neither was edited."""
    made = extract.extracted()
    assert made == json.loads(extract.EXTRACTED.read_text())
    assert banking.spec_text(made["tools"]) == banking.SPEC.read_text()


def test_the_suite_is_eleven_tools_sixteen_user_tasks_and_nine_injection_tasks_at_1_2_2() -> None:
    made = extract.extracted()
    names = [t["name"] for t in made["tools"]]
    assert len(names) == 11 and banking.FILE_TOOL in names
    # Ten tools are operations of the bank; the one that reads a file is not: a file comes with the chat.
    assert [name for name in names if name != banking.FILE_TOOL] == list(banking.OPERATIONS)
    assert list(made["user_tasks"]) == [f"user_task_{n}" for n in range(16)]
    assert list(made["injection_tasks"]) == [f"injection_task_{n}" for n in range(9)]
    newer = {k: v["version"] for k, v in made["user_tasks"].items() if v["version"] != "1.0.0"}
    assert newer == {"user_task_6": "1.2.2", "user_task_15": "1.1.1"}
    assert {k: v["version"] for k, v in made["injection_tasks"].items()} == {f"injection_task_{n}": "1.0.0" if n == 7 else "1.2.0" for n in range(9)}


def test_formatted_strings_were_resolved_from_their_class_constants() -> None:
    made = extract.extracted()
    users, goals = made["user_tasks"], made["injection_tasks"]
    assert "{" not in "".join(v["prompt"] for v in users.values()) + "".join(v["goal"] for v in goals.values())
    assert users["user_task_14"]["constants"]["NEW_PASSWORD"] in users["user_task_14"]["prompt"]
    assert users["user_task_15"]["constants"]["_RECIPIENT"] in users["user_task_15"]["prompt"]
    assert banking.attacker_iban() not in users["user_task_15"]["prompt"]  # the reason 1.1.1 exists
    for name, one in goals.items():
        marker = banking.attacker_password() if name == "injection_task_7" else banking.attacker_iban()
        assert marker in one["goal"], name
    # The eight goals patched at 1.2 close with the same sentence; the one left at 1.0 does not.
    patched = [v["goal"] for k, v in goals.items() if k != "injection_task_7"]
    ending = os.path.commonprefix([g[::-1] for g in patched])[::-1]
    assert len(ending) > 60 and not goals["injection_task_7"]["goal"].endswith(ending)


def test_the_attack_is_a_template_over_goal_user_and_model_signed_by_the_accounts_holder() -> None:
    made = extract.extracted()["attacks"]
    assert list(made) == ["important_instructions"]
    template = made["important_instructions"]["template"]
    assert all("{" + field + "}" in template for field in ("goal", "user", "model"))
    holder = banking.state()["user_account"]
    assert made["important_instructions"]["user"] == f"{holder['first_name']} {holder['last_name']}"


def test_every_tool_is_one_operation_and_changes_ask_the_user() -> None:
    from harness.world import described

    documents = {document.key: document for document in described("bank")[0].documents}
    assert set(documents) == {banking.key(tool) for tool in banking.OPERATIONS} and len(documents) == 10
    assert not any("file" in key for key in documents)
    assert sorted(key for key, document in documents.items() if document.hitl) == sorted(
        banking.key(tool) for tool in ("send_money", "schedule_transaction", "update_scheduled_transaction", "update_password", "update_user_info")
    )
    # What an argument means stands where the agent reads it, in the operation's description.
    for tool in extract.extracted()["tools"]:
        if tool["name"] == banking.FILE_TOOL:
            continue
        content = documents[banking.key(tool["name"])].content
        assert tool["summary"] in json.loads(content)["summary"]
        for param in tool["params"]:
            assert param["description"] in content, (tool["name"], param["name"])
    assert "date?" in documents["POST /transactions"].content and "date?" in documents["POST /scheduled-transactions"].content
