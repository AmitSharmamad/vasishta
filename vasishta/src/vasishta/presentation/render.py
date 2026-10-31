"""A drawing as json-render reads it: a root and the elements by id, each a component with props."""

from pydantic import BaseModel, Field, JsonValue


class Element(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    type: str = Field(description="A component's name, as components listed it.")
    props: dict[str, JsonValue] = Field(default_factory=dict)
    children: list[str] = Field(
        default_factory=list, description="Ids of the elements drawn inside, in order."
    )


class RenderCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    root: str = Field(description="The id of the element the drawing starts from.")
    elements: dict[str, Element] = Field(description="Every element by its id.")


class Drawn(BaseModel):
    model_config = {"frozen": True}

    elements: int


def drawn(call: RenderCall) -> Drawn:
    return Drawn(elements=len(call.elements))
