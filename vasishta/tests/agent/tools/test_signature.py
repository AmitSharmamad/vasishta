"""Every signature's shape puts the reason first, and the world's call never sees it."""

import pytest
from pydantic import ValidationError

from vasishta.agent.tools.signature import SIGNATURES
from vasishta.world.services.uninstall import UninstallCall

FIRST = ["reason", "citations"]
RESTS = {"reason": "the shop is retired", "citations": ["user#9801971717c5"]}


def test_the_reason_comes_first_and_a_world_call_carries_its_citations() -> None:
    for one in SIGNATURES:
        fields = list(one.shape.model_fields)
        first = FIRST if one.traits is not None else FIRST[:1]
        rides = [*first, "wait"] if one.traits is not None and one.traits.lasts else first
        assert fields[: len(rides)] == rides, one.name
        assert fields[len(rides) :] == list(one.call.model_fields), one.name
        required = one.shape.model_json_schema()["required"]
        assert required[: len(first)] == first, one.name


def test_split_hands_the_world_its_call_without_the_reason_or_the_sources() -> None:
    uninstall = next(one for one in SIGNATURES if one.name == "uninstall")
    cited = [*RESTS["citations"], "memory#a5191c7c3ca7"]
    asked = uninstall.split({**RESTS, "citations": cited, "names": ["shop"]})
    assert (asked.reason, asked.citations) == ("the shop is retired", cited)
    assert asked.call == UninstallCall(names=["shop"])


def test_a_call_without_a_reason_a_source_list_or_with_a_stray_field_is_refused() -> None:
    uninstall = next(one for one in SIGNATURES if one.name == "uninstall")
    with pytest.raises(ValidationError):
        uninstall.split({"names": ["shop"]})
    with pytest.raises(ValidationError):
        uninstall.split({**RESTS, "reason": "", "names": ["shop"]})
    with pytest.raises(ValidationError):
        uninstall.split({"reason": "tidy", "names": ["shop"]})  # no citations
    with pytest.raises(ValidationError):
        uninstall.split({**RESTS, "citations": ["result"], "names": ["shop"]})  # not a pointer
    with pytest.raises(ValidationError):
        uninstall.split({**RESTS, "names": ["shop"], "force": True})
