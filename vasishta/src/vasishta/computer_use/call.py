"""What the computer use tools take, the act a desktop is sent, and what the desktop answers."""

from typing import Literal, Self

from pydantic import BaseModel, Field, model_validator

from vasishta.pointers import Openable, WindowId, WindowPointer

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

    window: WindowPointer
    action: Literal["move", "click", "double_click", "right_click", "scroll"]
    #: Below zero in a menu that opened past the window's edge.
    x: int = Field(description="From the window's left edge, as its controls give it.")
    y: int = Field(description="From the window's top edge.")
    scroll_y: int | None = Field(default=None, description="Down is positive.")

    @model_validator(mode="after")
    def fits(self) -> Self:
        if (self.action == "scroll") != (self.scroll_y is not None):
            message = "scroll_y goes with the action scroll, and scroll needs it"
            raise ValueError(message)
        return self


class KeyboardCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    window: WindowPointer
    text: str = ""
    keys: list[Key] = Field(
        default=[],
        description="Held ones first: ['Shift', 'Tab'], or ['Meta'] with text 'a'.",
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


class OpenCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    pointer: Openable = Field(
        description=(
            "What to open, as its pointer: file#/files/plan.md, chat#, memory#, document#, "
            "timer#, window#, app#name, or a message or result of this chat."
        )
    )


class Opening(BaseModel):
    """What the page is told to open, once the server has found it."""

    model_config = {"frozen": True}

    kind: str
    #: The file's path, the chat's id, the row's whole id, or the message's hash.
    id: str
    #: The chat that holds a message or a result; none for every other kind.
    chat: str | None = None
    #: The chat that asked for it, so the desktop's Stop reaches that chat's turn.
    by: str | None = None


class SeeCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    window: WindowPointer
    image: bool = Field(
        default=False,
        description="True for a picture of the window too, when you read pictures.",
    )


class CloseCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    window: WindowPointer


#: The most things one gather brings together: as many as stand side by side in one view.
TOGETHER = 7


class GatherCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    pointers: list[Openable] = Field(
        min_length=1,
        max_length=TOGETHER,
        description="What belongs together: chat#, window#, or the file# an open window shows.",
    )


class Gathered(BaseModel):
    """What a gather answers: the names of the chats and windows it brought together."""

    model_config = {"frozen": True}

    found: list[str]


class Act(BaseModel):
    """One call on its way to the user's desktop, under the id its screen comes back by."""

    model_config = {"frozen": True}

    id: str
    #: The tool it comes from, so the page knows a see from a close.
    tool: str
    call: MouseCall | KeyboardCall | Opening | SeeCall | CloseCall | GatherCall


class Control(BaseModel):
    """One thing in a window that can be clicked or typed into, and its point in that window."""

    model_config = {"frozen": True}

    role: str
    name: str
    #: What a field holds, or whether a box is ticked; none for a button, and for a password.
    value: str | None = None
    x: int
    y: int


class Screen(BaseModel):
    """The window an act, an open or a see named, as it is now; after a close, the one in front."""

    model_config = {"frozen": True}

    #: The name of what the act landed on; none when nothing there took it.
    landed: str | None
    #: The window's name; none when none is open.
    window: str | None
    #: The words the window shows.
    text: str
    controls: list[Control]
    #: The window's id; none when none is open.
    id: WindowId | None = None
    #: The user has taken the window over: nothing lands in it until they give it back.
    taken: bool = False
    #: Where the picture of the window is kept, after a see that asked for one.
    picture: str | None = None


#: Where a window stands on the desktop.
State = Literal["front", "open", "minimised"]


class Shown(BaseModel):
    """One window as the desktop page reports it."""

    model_config = {"frozen": True, "extra": "forbid"}

    id: str = Field(min_length=12, max_length=12)
    #: The app's own name, as the registry has it, not the window's title.
    app: str
    #: What it shows, as its pointer: a file, a chat, a timer; none for an app's own page.
    shows: str | None
    title: str
    state: State
    opened_by: Literal["user", "agent"]


class Report(BaseModel):
    """The page's whole list of windows: sent when it connects and after every change."""

    model_config = {"frozen": True, "extra": "forbid"}

    kind: Literal["windows"]
    windows: list[Shown]


class Answer(BaseModel):
    """The page's answer to one act: the screen after it, and the picture when one was asked."""

    model_config = {"frozen": True, "extra": "forbid"}

    kind: Literal["screen"]
    act: str
    screen: Screen
    #: The picture as base64 PNG; none when none was asked, or the page cannot take one.
    picture: str | None = None
