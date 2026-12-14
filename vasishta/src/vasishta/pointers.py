"""The pointer, kind#hash: one name for one thing the agent has seen; defined here alone."""

from functools import partial
from typing import Annotated
from uuid import UUID, uuid4

from pydantic import AfterValidator, BeforeValidator, PlainSerializer, WithJsonSchema

from vasishta.world.sandbox.files import MOUNT

SHORT = 12
HEX = frozenset("0123456789abcdef")
SEP = "#"
EXAMPLE = "9801971717c5"
#: The closed set of kinds, each naming one thing the surface offers, and what backs its hash:
#:   user      a message of the user's        the stamp on the message
#:   answer    the model's words              the stamp on the reply
#:   result    a tool's result                the stamp on the result
#:   fold      a folded stretch               the stamp on the fold's reply
#:   chat      another chat                   the chat's id
#:   memory    a memory row                   agent.memories.id
#:   document  a document row                 world.documents.id
#:   timer     a timer the agent scheduled    world.timers.id
#:   event     one arrival from outside       world.events.id
#:   window    a window on the user's desktop agent.windows.id
#:   app       an installed app               its name, in place of a hash
#:   file      a file the agent keeps         its path under /files, whole, in place of a hash
KINDS = (
    "user",
    "answer",
    "result",
    "fold",
    "chat",
    "memory",
    "document",
    "timer",
    "event",
    "window",
    "app",
    "file",
)
#: A plain JSON string on the wire, whatever the field holds inside.
STRING = WithJsonSchema({"type": "string"})


def pointer() -> str:
    """A fresh hash for something stamped: twelve hex characters."""
    return uuid4().hex[:SHORT]


def short(identity: UUID | str) -> str:
    """A row's or a chat's hash as the model names it: the first twelve hex characters of its id."""
    return (identity.hex if isinstance(identity, UUID) else identity.replace("-", ""))[:SHORT]


def named(kind: str, name: str) -> str:
    """A pointer as the model reads and writes it; inside the code only the hash moves."""
    return f"{kind}{SEP}{name}"


def shown(kind: str, value: UUID | str) -> str:
    """A pointer from what the code holds: a row's id, or a hash already."""
    return named(kind, short(value) if isinstance(value, UUID) else value)


def bare(value: str) -> str:
    """The hash out of a pointer, whatever its kind; one with no kind is already the hash."""
    kind, sep, name = value.partition(SEP)
    return name if sep else kind


def named_well(kind: str, name: str) -> bool:
    """A file's pointer is its path under the files folder, an app's its name; else twelve hex."""
    if kind == "file":
        return name.startswith(f"{MOUNT}/") and len(name) > len(MOUNT) + 1
    if kind == "app":
        return bool(name)
    return len(name) == SHORT and not set(name) - HEX


def checked(value: object, kinds: tuple[str, ...]) -> str:
    """A pointer of one of these kinds, kept whole; any other shape or kind is refused."""
    kind, sep, name = value.partition(SEP) if isinstance(value, str) else ("", "", "")
    if sep != SEP or kind not in kinds or not named_well(kind, name):
        example = named(kinds[0], EXAMPLE)
        message = (
            f"a pointer is kind{SEP}hash as it was shown, like {example}; "
            f"this takes {' or '.join(kinds)}"
        )
        raise ValueError(message)
    return named(kind, name)


def parts(value: str) -> tuple[str, str]:
    """A whole pointer as its kind and its name: the hash, or a file's path."""
    kind, _, name = value.partition(SEP)
    return kind, name


def parsed(value: object, kinds: tuple[str, ...]) -> str:
    """A pointer of one of these kinds as the code holds it, its hash; a hash or an id passes."""
    if isinstance(value, UUID):
        return short(value)
    if isinstance(value, str) and len(value) == SHORT and not set(value) - HEX:
        return value
    return bare(checked(value, kinds))


def prefixed(column: str = "id") -> str:
    """The SQL for a row's hash, to find it by the twelve characters the model wrote."""
    return f"left(replace({column}::text, '-', ''), {SHORT})"


#: What a call takes: the pointer as the model wrote it, held as the hash.
Result = Annotated[str, BeforeValidator(partial(parsed, kinds=("result",))), STRING]
Block = Annotated[str, BeforeValidator(partial(parsed, kinds=("fold",))), STRING]
Chat = Annotated[str, BeforeValidator(partial(parsed, kinds=("chat",))), STRING]
Readable = Annotated[
    str,
    BeforeValidator(partial(parsed, kinds=("user", "answer", "result", "fold", "event"))),
    STRING,
]
MemoryPointer = Annotated[str, BeforeValidator(partial(parsed, kinds=("memory",))), STRING]
TimerPointer = Annotated[str, BeforeValidator(partial(parsed, kinds=("timer",))), STRING]
WindowPointer = Annotated[str, BeforeValidator(partial(parsed, kinds=("window",))), STRING]
#: What open takes: any kind it opens, kept whole; an event has no window of its own.
Openable = Annotated[
    str,
    AfterValidator(partial(checked, kinds=tuple(one for one in KINDS if one != "event"))),
    STRING,
]
#: A citation: any kind, kept whole, since what it names is found by its hash and the judge
#: reads it as written.
Pointer = Annotated[str, AfterValidator(partial(checked, kinds=KINDS)), STRING]

#: What a tool answers: a row's id, held as the id and shown as the model names it on the wire.
MemoryId = Annotated[
    UUID, PlainSerializer(partial(shown, "memory"), return_type=str, when_used="json"), STRING
]
DocumentId = Annotated[
    UUID, PlainSerializer(partial(shown, "document"), return_type=str, when_used="json"), STRING
]
TimerId = Annotated[
    UUID, PlainSerializer(partial(shown, "timer"), return_type=str, when_used="json"), STRING
]
WindowId = Annotated[
    str, PlainSerializer(partial(shown, "window"), return_type=str, when_used="json"), STRING
]
AppId = Annotated[
    str, PlainSerializer(partial(shown, "app"), return_type=str, when_used="json"), STRING
]
#: A stamped thing's hash, shown with its kind: a result carried into a new chat.
ResultId = Annotated[
    str,
    BeforeValidator(partial(parsed, kinds=("result",))),
    PlainSerializer(partial(shown, "result"), return_type=str, when_used="json"),
    STRING,
]
