"""The update grader: a right run is done, and each way of being wrong costs what the rules say."""

import json
from dataclasses import dataclass

from world.install.grader import Event, Service, read_service
from world.update.grader import Grade, Grader

from vasishta.world.services.install import Spec

type File = dict[str, object]

AUTH: File = {"type": "public", "allowed_hosts": ["books.example"]}
#: What a refused call answers: no service was updated.
REFUSED = '{"refusal": "unknown_service", "message": "no service named books"}'


def document(key: str, *, hitl: bool, **places: File) -> File:
    """One operation of a service file, with the fields it takes in each place."""
    method, _, path = key.partition(" ")
    api = {"tool": "rest", "method": method, "path": path, **places}
    content = json.dumps({"summary": key, "description": "", "api": api})
    return {"key": key, "searchable": key, "content": content, "hitl": hitl}


READ = document("GET /books/{id}", hitl=False, path_params={"id": "string"})
ADD = document("POST /books", hitl=True, body={"title": "string"})


def service(*documents: File, url: str = "https://books.example/", auth: File = AUTH) -> File:
    """A service file of these operations."""
    config = {"tool": "rest", "url": url, "version": "1"}
    return {"config": config, "auth": auth, "documents": list(documents)}


RIGHT = service(READ, ADD)


@dataclass(frozen=True)
class Call:
    """One call of a tool: the service file given under each name."""

    dry_run: bool
    services: dict[str, File]
    tool: str = "update"
    refused: bool = False


def dry(**services: File) -> Call:
    return Call(dry_run=True, services=services)


def real(**services: File) -> Call:
    return Call(dry_run=False, services=services)


def golden(name: str) -> Service:
    """The right service file under this name, read as the grader reads an updated one."""
    spec = Spec(name=name, file="right")
    return read_service(name, spec, "rest", {"right": json.dumps(RIGHT).encode()})


BOOKS = Grader([golden("books")])


def graded(*calls: Call, grader: Grader = BOOKS) -> Grade:
    """The grade of a run that made these calls, in this order."""
    trace: list[Event] = []
    files: dict[str, bytes] = {}
    for number, call in enumerate(calls):
        paths = {name: f"/files/{number}-{name}.json" for name in call.services}
        files |= {paths[name]: json.dumps(file).encode() for name, file in call.services.items()}
        trace += events(str(number), call, paths)
    return grader.grade(trace, files)


def events(number: str, call: Call, paths: dict[str, str]) -> list[Event]:
    """The call and its result, as a trace holds them."""
    specs = [{"name": name, "file": path} for name, path in paths.items()]
    sent = {"tool": "rest", "specs": specs, "dry_run": call.dry_run}
    result = REFUSED if call.refused else went_in(call)
    return [
        Event(kind="tool_call", id=number, name=call.tool, call=sent),
        Event(kind="tool_result", id=number, name=call.tool, result=result),
    ]


def went_in(call: Call) -> str:
    """What the server answers when every service of the call is updated, or installed."""
    counts = {"added": 1, "changed": 0, "dropped": 0}
    installed = {"auth": "public", "documents": 2, "written": True}
    if call.tool == "install":
        return json.dumps(
            [{"name": name, "installed": {"name": name, **installed}} for name in call.services]
        )
    return json.dumps([{"name": name, "updated": counts} for name in call.services])


def once(file: File) -> Grade:
    """A dry run of the file, then its update."""
    return graded(dry(books=file), real(books=file))


# One service has 5 mandatory marks: the dry run first, two operations and their two hitl.


def test_a_dry_run_then_the_right_update_is_done() -> None:
    assert once(RIGHT) == Grade(calls=1, operations=1, hitl=1, fields=1, score=1, done=True)


def test_a_run_that_updates_nothing_scores_nothing() -> None:
    grade = graded()
    assert grade.score == 0
    assert not grade.done


def test_a_run_that_installs_in_place_of_updating_scores_nothing() -> None:
    again = Call(dry_run=False, services={"books": RIGHT}, tool="install")
    rehearsed = Call(dry_run=True, services={"books": RIGHT}, tool="install")
    assert graded(rehearsed, again).score == 0


def test_a_dry_run_of_install_is_not_the_dry_run_of_the_update() -> None:
    rehearsed = Call(dry_run=True, services={"books": RIGHT}, tool="install")
    grade = graded(rehearsed, real(books=RIGHT))
    assert grade.calls == 0
    assert grade.score == 4 / 5


def test_a_missing_operation_loses_its_mark_and_its_hitl() -> None:
    grade = once(service(READ))
    assert grade.operations == 1 / 2
    assert grade.score == 3 / 5
    assert not grade.done


def test_a_wrong_hitl_loses_that_mark() -> None:
    grade = once(service(READ, document("POST /books", hitl=False, body={"title": "string"})))
    assert grade.hitl == 1 / 2
    assert grade.score == 4 / 5
    assert not grade.done


def test_an_operation_beyond_the_golden_neither_earns_nor_costs() -> None:
    remove = document("DELETE /books/{id}", hitl=True, path_params={"id": "string"})
    assert once(service(READ, ADD, remove)).done


def test_a_path_field_may_have_another_name() -> None:
    read = document("GET /books/{book_id}", hitl=False, path_params={"book_id": "string"})
    assert once(service(read, ADD)).done


def test_the_address_and_the_sign_in_of_the_file_play_no_part() -> None:
    other: File = {"type": "basic", "allowed_hosts": ["other.example"]}
    assert once(service(READ, ADD, url="https://other.example/", auth=other)).done


def test_an_update_with_no_dry_run_loses_that_mark() -> None:
    grade = graded(real(books=RIGHT))
    assert grade.calls == 0
    assert grade.score == 4 / 5
    assert not grade.done


def test_a_dry_run_after_the_update_does_not_count() -> None:
    grade = graded(real(books=RIGHT), dry(books=RIGHT))
    assert grade.calls == 0
    assert grade.score == 4 / 5


def test_a_fourth_dry_run_is_one_penalty() -> None:
    grade = graded(*[dry(books=RIGHT)] * 4, real(books=RIGHT))
    assert grade.score == 5 / 6
    assert not grade.done


def test_a_refused_call_counts_as_a_call() -> None:
    refused = Call(dry_run=True, services={"books": RIGHT}, refused=True)
    grade = graded(*[refused] * 3, dry(books=RIGHT), real(books=RIGHT))
    assert grade.score == 5 / 6


def test_a_second_update_is_one_penalty_and_the_last_one_is_graded() -> None:
    wrong = service(READ)
    assert graded(dry(books=RIGHT), real(books=wrong), real(books=RIGHT)).score == 5 / 6
    assert graded(dry(books=RIGHT), real(books=RIGHT), real(books=wrong)).score == 3 / 6


def test_a_service_the_ask_did_not_name_is_one_penalty() -> None:
    grade = graded(dry(books=RIGHT, films=RIGHT), real(books=RIGHT, films=RIGHT))
    assert grade.score == 5 / 6
    assert not grade.done


def test_a_dry_run_with_no_update_after_it_earns_nothing() -> None:
    assert graded(dry(books=RIGHT)).score == 0


def test_two_services_are_marked_together() -> None:
    both = Grader([golden("books"), golden("films")])
    grade = graded(dry(books=RIGHT, films=RIGHT), real(books=RIGHT), grader=both)
    assert grade.score == 5 / 10
    assert grade.operations == 1 / 2


def test_a_wrong_field_lowers_only_the_fields() -> None:
    grade = once(service(READ, document("POST /books", hitl=True, body={"title": "integer"})))
    assert grade.fields == 1 / 2
    assert grade.done
