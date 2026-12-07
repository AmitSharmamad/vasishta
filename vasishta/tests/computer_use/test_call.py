"""What mouse and keyboard refuse at the edge: a scroll with no distance, a press of nothing."""

import pytest
from pydantic import ValidationError

from vasishta.computer_use.call import KeyboardCall, MouseCall


def test_scroll_takes_a_distance_and_nothing_else_does() -> None:
    assert MouseCall(action="scroll", x=1, y=2, scroll_y=-300).scroll_y == -300
    with pytest.raises(ValidationError):
        MouseCall(action="scroll", x=1, y=2)
    with pytest.raises(ValidationError):
        MouseCall(action="click", x=1, y=2, scroll_y=300)


def test_text_is_typed_alone_or_is_one_character_with_keys() -> None:
    assert KeyboardCall(text="Team lunch").keys == []
    assert KeyboardCall(text="a", keys=["Meta"]).text == "a"
    assert KeyboardCall(keys=["Shift", "Tab"]).text == ""
    with pytest.raises(ValidationError):
        KeyboardCall()
    with pytest.raises(ValidationError):
        KeyboardCall(text="Team lunch", keys=["Meta"])


def test_a_key_the_list_does_not_hold_is_refused() -> None:
    with pytest.raises(ValidationError):
        KeyboardCall.model_validate({"keys": ["F13"]})
