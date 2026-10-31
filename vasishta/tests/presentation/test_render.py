"""A render call is json-render's spec: a root, the elements by id, each a type with props."""

import pytest
from pydantic import ValidationError

from vasishta.presentation.render import Element, RenderCall, drawn

TREE = {
    "root": "page",
    "elements": {
        "page": {"type": "Card", "props": {"title": "Revenue"}, "children": ["t"]},
        "t": {
            "type": "Table",
            "props": {"columns": ["month", "total"], "rows": [["Jan", "4,200"]]},
        },
    },
}


def test_a_spec_validates_as_written_and_counts_its_elements() -> None:
    call = RenderCall.model_validate(TREE)
    assert call.root == "page"
    assert call.elements["page"].children == ["t"]
    assert call.elements["t"] == Element(
        type="Table", props={"columns": ["month", "total"], "rows": [["Jan", "4,200"]]}
    )
    assert drawn(call).elements == 2
    assert call.model_dump() == {
        "root": "page",
        "elements": {
            "page": {"type": "Card", "props": {"title": "Revenue"}, "children": ["t"]},
            "t": {
                "type": "Table",
                "props": {"columns": ["month", "total"], "rows": [["Jan", "4,200"]]},
                "children": [],
            },
        },
    }


def test_a_stray_field_or_a_missing_root_is_refused_by_the_shape() -> None:
    with pytest.raises(ValidationError):
        RenderCall.model_validate({"elements": TREE["elements"]})
    with pytest.raises(ValidationError):
        RenderCall.model_validate({**TREE, "state": {}})
    with pytest.raises(ValidationError):
        RenderCall.model_validate(
            {"root": "a", "elements": {"a": {"type": "Text", "props": {}, "slots": []}}}
        )
