"""What mouse and keyboard refuse at the edge: a scroll with no distance, a press of nothing."""

import pytest
from pydantic import ValidationError

from vasishta.computer_use.call import KeyboardCall, MouseCall

PLAN = "window#a1f3c0e2d9b4"


def test_scroll_takes_a_distance_and_nothing_else_does() -> None:
    assert MouseCall(window=PLAN, action="scroll", x=1, y=2, scroll_y=-300).scroll_y == -300
    with pytest.raises(ValidationError):
        MouseCall(window=PLAN, action="scroll", x=1, y=2)
    with pytest.raises(ValidationError):
        MouseCall(window=PLAN, action="click", x=1, y=2, scroll_y=300)


def test_text_is_typed_alone_or_is_one_character_with_keys() -> None:
    assert KeyboardCall(window=PLAN, text="Team lunch").keys == []
    assert KeyboardCall(window=PLAN, text="a", keys=["Meta"]).text == "a"
    assert KeyboardCall(window=PLAN, keys=["Shift", "Tab"]).text == ""
    with pytest.raises(ValidationError):
        KeyboardCall(window=PLAN)
    with pytest.raises(ValidationError):
        KeyboardCall(window=PLAN, text="Team lunch", keys=["Meta"])


def test_a_key_the_list_does_not_hold_is_refused() -> None:
    with pytest.raises(ValidationError):
        KeyboardCall.model_validate({"window": PLAN, "keys": ["F13"]})
