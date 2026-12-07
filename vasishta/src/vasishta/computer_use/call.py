"""What mouse and keyboard take, the act a desktop is sent, and the screen it answers with."""

from typing import Literal, Self

from pydantic import BaseModel, Field, model_validator

#: The keys that are not characters, as the browser names them.
Key = Literal[
    "Enter",
    "Tab",
    "Escape",
    "Backspace",
    "Delete",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Shift",
    "Control",
    "Alt",
    "Meta",
]


class MouseCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    action: Literal["move", "click", "double_click", "right_click", "scroll"]
    x: int = Field(ge=0, description="Pixels from the left edge, as the last screen gave them.")
    y: int = Field(ge=0, description="Pixels from the top edge, as the last screen gave them.")
    scroll_y: int | None = Field(
        default=None, description="For scroll alone: pixels, down is positive, up is negative."
    )

    @model_validator(mode="after")
    def fits(self) -> Self:
        if (self.action == "scroll") != (self.scroll_y is not None):
            message = "scroll_y goes with the action scroll, and scroll needs it"
            raise ValueError(message)
        return self


class KeyboardCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    text: str = Field(
        default="",
        description="What to type. With keys, the one character pressed with them, or nothing.",
    )
    keys: list[Key] = Field(
        default=[],
        description="Special keys pressed together, the held ones first: ['Enter'], "
        "['Shift', 'Tab'], or ['Meta'] with the text 'a' to select all.",
    )

    @model_validator(mode="after")
    def fits(self) -> Self:
        if not self.text and not self.keys:
            message = "give text to type, keys to press, or one character with keys"
            raise ValueError(message)
        if self.keys and len(self.text) > 1:
            message = "with keys, text is one character: type a longer text in a call of its own"
            raise ValueError(message)
        return self


class Act(BaseModel):
    """One call on its way to the user's desktop, under the id its screen comes back by."""

    model_config = {"frozen": True}

    id: str
    call: MouseCall | KeyboardCall


class Control(BaseModel):
    """One thing on the screen that can be clicked or typed into, and the point to click it at."""

    model_config = {"frozen": True}

    role: str
    name: str
    #: What a field holds, or whether a box is ticked; none for a button, and for a password.
    value: str | None = None
    x: int
    y: int


class Screen(BaseModel):
    """The desktop after an act, as the user sees it."""

    model_config = {"frozen": True}

    #: The name of what the act landed on; none when nothing there took it.
    landed: str | None
    #: The window in front; none when no window is open.
    window: str | None
    #: The words the window in front shows.
    text: str
    controls: list[Control]
