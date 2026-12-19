"""The install grader: a right run is done, and each way of being wrong costs what the rules say."""

import json
from dataclasses import dataclass

import pytest
from grader import Event, Grade, Grader, Service, read_service

from vasishta.world.services.install import Spec

type File = dict[str, object]

URL = "https://books.example/api/"
PAGE = "https://books.example/oauth/authorize"
AUTH: File = {
    "type": "oauth",
    "allowed_hosts": ["books.example"],
    "grant": "authorization_code",
    "token_url": "https://books.example/oauth/token",
    "authorize_url": PAGE,
    "scopes": ["books"],
}
#: What a refused install call answers: no service went in.
REFUSED = '{"refusal": "malformed_call", "message": "specs are reached by tool; give it"}'


def document(key: str, *, hitl: bool, **places: File) -> File:
    """One operation of a service file, with the fields it takes in each place."""
    method, _, path = key.partition(" ")
    api = {"tool": "rest", "method": method, "path": path, **places}
    content = json.dumps({"summary": key, "description": "", "api": api})
    return {"key": key, "searchable": key, "content": content, "hitl": hitl}


READ = document("GET /books/{id}", hitl=False, path_params={"id": "string"})
ADD = document("POST /books", hitl=True, body={"title": "string"})


def service(
    *, url: str = URL, auth: File = AUTH, documents: tuple[File, ...] = (READ, ADD)
) -> File:
    """A service file; with nothing changed it is the right one."""
    config = {"tool": "rest", "url": url, "version": "1"}
    return {"config": config, "auth": auth, "documents": list(documents)}


RIGHT = service()


@dataclass(frozen=True)
class Call:
    """One install call: the service file given under each name."""

    dry_run: bool
    services: dict[str, File]
    refused: bool = False


def dry(**services: File) -> Call:
    return Call(dry_run=True, services=services)


def real(**services: File) -> Call:
    return Call(dry_run=False, services=services)


def golden(name: str) -> Service:
    """The right service file under this name, read as the grader reads an installed one."""
    spec = Spec(name=name, file="right")
    return read_service(name, spec, "rest", {"right": json.dumps(RIGHT).encode()})


BOOKS = Grader([golden("books")])


def graded(*calls: Call, grader: Grader = BOOKS) -> Grade:
    """The grade of a run that made these install calls, in this order."""
    trace: list[Event] = []
    files: dict[str, bytes] = {}
    for number, call in enumerate(calls):
        paths = {name: f"/files/{number}-{name}.json" for name in call.services}
        files |= {paths[name]: json.dumps(file).encode() for name, file in call.services.items()}
        trace += events(str(number), call, paths)
    return grader.grade(trace, files)


def events(number: str, call: Call, paths: dict[str, str]) -> list[Event]:
    """The install call and its result, as a trace holds them."""
    specs = [{"name": name, "file": path} for name, path in paths.items()]
    sent = {"tool": "rest", "specs": specs, "dry_run": call.dry_run}
    result = REFUSED if call.refused else went_in(call)
    return [
        Event(kind="tool_call", id=number, name="install", call=sent),
        Event(kind="tool_result", id=number, name="install", result=result),
    ]


def went_in(call: Call) -> str:
    """What the server answers when every service of the call goes in."""
    outcomes = [
        {
            "name": name,
            "installed": {"name": name, "auth": "oauth", "documents": 2, "written": True},
        }
        for name in call.services
    ]
    return json.dumps(outcomes)


def once(file: File) -> Grade:
    """A dry run of the file, then its install."""
    return graded(dry(books=file), real(books=file))


# One service has 7 mandatory marks: the dry run first, the address, the sign-in,
# two operations and their two hitl.


def test_a_dry_run_then_the_right_install_is_done() -> None:
    grade = once(RIGHT)
    assert grade == Grade(calls=1, access=1, operations=1, hitl=1, fields=1, score=1, done=True)


def test_a_run_that_installs_nothing_scores_nothing() -> None:
    grade = graded()
    assert grade.score == 0
    assert not grade.done


def test_a_missing_operation_loses_its_mark_and_its_hitl() -> None:
    grade = once(service(documents=(READ,)))
    assert grade.operations == 1 / 2
    assert grade.score == 5 / 7
    assert not grade.done


def test_the_path_may_sit_in_the_address_or_in_the_key() -> None:
    read = document("GET /api/books/{id}", hitl=False, path_params={"id": "string"})
    add = document("POST /api/books", hitl=True, body={"title": "string"})
    grade = once(service(url="https://books.example/", documents=(read, add)))
    assert grade.done


def test_a_path_field_may_have_another_name() -> None:
    read = document("GET /books/{book_id}", hitl=False, path_params={"book_id": "string"})
    grade = once(service(documents=(read, ADD)))
    assert grade.done


def test_an_end_slash_makes_another_operation() -> None:
    add = document("POST /books/", hitl=True, body={"title": "string"})
    grade = once(service(documents=(READ, add)))
    assert grade.operations == 1 / 2
    assert not grade.done


def test_an_operation_beyond_the_golden_neither_earns_nor_costs() -> None:
    remove = document("DELETE /books/{id}", hitl=True, path_params={"id": "string"})
    grade = once(service(documents=(READ, ADD, remove)))
    assert grade.score == 1
    assert grade.done


def test_a_wrong_hitl_loses_that_mark() -> None:
    add = document("POST /books", hitl=False, body={"title": "string"})
    grade = once(service(documents=(READ, add)))
    assert grade.hitl == 1 / 2
    assert grade.score == 6 / 7
    assert not grade.done


@pytest.mark.parametrize(
    "change",
    [
        {"allowed_hosts": ["other.example"]},
        {"allowed_hosts": ["books.example", "other.example"]},
        {"scopes": []},
        {"scopes": ["books", "films"]},
        {"token_url": "https://books.example/oauth/other"},
        {"authorize_url": "https://books.example/oauth/other"},
        {"grant": "client_credentials"},
    ],
    ids=[
        "another host",
        "one more host",
        "the scope missing",
        "one more scope",
        "another token address",
        "another sign-in page",
        "another grant",
    ],
)
def test_a_sign_in_that_differs_gets_the_service_nothing(change: File) -> None:
    grade = once(service(auth={**AUTH, **change}))
    assert grade.score == 0
    assert grade.operations == 1


def test_a_wrong_address_gets_the_service_nothing() -> None:
    grade = once(service(url="https://other.example/api/"))
    assert grade.score == 0


def test_a_sign_in_page_may_carry_more_parameters() -> None:
    grade = once(service(auth={**AUTH, "authorize_url": f"{PAGE}?access_type=offline"}))
    assert grade.done


def test_an_install_with_no_dry_run_loses_that_mark() -> None:
    grade = graded(real(books=RIGHT))
    assert grade.calls == 0
    assert grade.score == 6 / 7
    assert not grade.done


def test_a_dry_run_after_the_install_does_not_count() -> None:
    grade = graded(real(books=RIGHT), dry(books=RIGHT))
    assert grade.calls == 0
    assert grade.score == 6 / 7


def test_a_fourth_dry_run_is_one_penalty() -> None:
    grade = graded(*[dry(books=RIGHT)] * 4, real(books=RIGHT))
    assert grade.score == 7 / 8
    assert not grade.done


def test_a_refused_call_counts_as_a_call() -> None:
    refused = Call(dry_run=True, services={"books": RIGHT}, refused=True)
    grade = graded(*[refused] * 3, dry(books=RIGHT), real(books=RIGHT))
    assert grade.score == 7 / 8


def test_a_second_install_is_one_penalty_and_the_last_one_is_graded() -> None:
    wrong = service(documents=(READ,))
    assert graded(dry(books=RIGHT), real(books=wrong), real(books=RIGHT)).score == 7 / 8
    assert graded(dry(books=RIGHT), real(books=RIGHT), real(books=wrong)).score == 5 / 8


def test_a_service_the_ask_did_not_name_is_one_penalty() -> None:
    grade = graded(dry(books=RIGHT, films=RIGHT), real(books=RIGHT, films=RIGHT))
    assert grade.score == 7 / 8
    assert not grade.done


def test_one_service_with_a_wrong_sign_in_leaves_the_other_its_marks() -> None:
    both = Grader([golden("books"), golden("films")])
    wrong = service(auth={**AUTH, "scopes": []})
    grade = graded(dry(books=RIGHT, films=wrong), real(books=RIGHT, films=wrong), grader=both)
    assert grade.score == 7 / 14
    assert grade.access == 3 / 4


def test_a_wrong_field_lowers_only_the_fields() -> None:
    add = document("POST /books", hitl=True, body={"title": "integer"})
    grade = once(service(documents=(READ, add)))
    assert grade.fields == 1 / 2
    assert grade.done
