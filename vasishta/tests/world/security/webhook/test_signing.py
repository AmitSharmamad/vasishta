"""Where an event's type and id come from, and how a handshake is told from traffic."""

from vasishta.world.security.webhook.handshake import ACCEPTED, Echo, ExpectTest, NoHandshake
from vasishta.world.security.webhook.paths import at, header
from vasishta.world.security.webhook.signing import User
from vasishta.world.security.webhook.token import Token

PAYLOAD = {"type": "url_verification", "challenge": "abc", "items": [{"name": "Invoice"}]}


def test_the_type_comes_from_the_header_first() -> None:
    scheme = Token(header="T", type_header="X-Event", type_path="/type")
    assert scheme.event_type({"x-event": "push"}, PAYLOAD) == "push"


def test_then_from_the_path_into_the_body() -> None:
    scheme = Token(header="T", type_path="/type")
    assert scheme.event_type({}, PAYLOAD) == "url_verification"


def test_else_every_event_is_an_event() -> None:
    assert Token(header="T").event_type({}, PAYLOAD) == "event"
    assert Token(header="T", type_path="/missing").event_type({}, PAYLOAD) == "event"


def test_the_id_comes_from_its_header_or_is_absent() -> None:
    assert Token(header="T", id_header="X-Id").event_id({"X-Id": "d1"}) == "d1"
    assert Token(header="T").event_id({"X-Id": "d1"}) is None


def test_paths_reach_into_lists_and_stop_at_a_missing_step() -> None:
    assert at(PAYLOAD, "/items/0/name") == "Invoice"
    assert at(PAYLOAD, "/items/9/name") is None
    assert at(PAYLOAD, "/type/deeper") is None
    assert header({"Content-Type": "a"}, "content-type") == "a"


def test_an_echo_handshake_answers_with_the_challenge() -> None:
    echo = Echo(match="url_verification", challenge_path="/challenge", reply_field="challenge")
    assert echo.answer("url_verification", PAYLOAD) == {"challenge": "abc"}
    assert echo.answer("message", PAYLOAD) is None
    assert (echo.status, echo.starts) == (200, "pending_handshake")


def test_an_expected_test_is_accepted_and_is_not_an_event() -> None:
    test = ExpectTest(match="ping")
    assert test.answer("ping", PAYLOAD) == ACCEPTED
    assert test.answer("issues", PAYLOAD) is None
    assert (test.status, test.starts) == (202, "pending_handshake")


def test_no_handshake_means_everything_is_an_event_and_the_webhook_starts_live() -> None:
    assert NoHandshake().answer("ping", PAYLOAD) is None
    assert NoHandshake().starts == "live"


def test_a_secret_the_user_pastes_is_neither_made_nor_read_from_a_reply() -> None:
    assert User().made() is None
    assert User().read({"secret": "s"}) is None
