"""A .proto text in pieces, each statement as written, with the vendor's own options as comments."""

from dataclasses import dataclass

from google.protobuf.descriptor_pb2 import FileDescriptorProto

#: Where a file keeps what it defines, and a service its methods: protobuf's field numbers.
MESSAGES = FileDescriptorProto.MESSAGE_TYPE_FIELD_NUMBER
ENUMS = FileDescriptorProto.ENUM_TYPE_FIELD_NUMBER
SERVICES = FileDescriptorProto.SERVICE_FIELD_NUMBER
EXTENSIONS = FileDescriptorProto.EXTENSION_FIELD_NUMBER
METHODS = 2
#: The name of every piece that extends a message; it has none of its own.
EXTEND = "extend"
#: protoc counts a tab up to the next eighth column.
TAB = 8


@dataclass(frozen=True)
class Piece:
    """A message, an enum, an rpc in a service of its own, or a statement that is about the file."""

    #: What it defines: 'package.Message' or 'package.Service/Method'; none for one about the file.
    name: str
    text: str


@dataclass(frozen=True)
class Place:
    """Something protoc found: where it starts and ends, its path, and the comment above it."""

    start: int
    end: int
    path: tuple[int, ...]
    comment: str


def taken(file: FileDescriptorProto, proto: str) -> list[Piece]:
    """The file in pieces, top down, without its imports."""
    text = proto.encode().expandtabs(TAB)
    places = placed(file, text)
    names = named(file)
    own = options(text, places)
    pieces: list[Piece] = []
    after = 0
    for one in places:
        is_rpc = one.path[0] == SERVICES
        if one.start < after or (is_rpc and one.path not in names):
            continue
        after = one.end
        if text.startswith(b"import", one.start):
            continue
        name = names.get(one.path, "")
        said = (commented(one.comment.encode()) + changed(text, one, own)).decode()
        service = name.partition("/")[0].rpartition(".")[2]
        pieces.append(Piece(name, f"service {service} {{\n{said}\n}}" if is_rpc else said))
    return pieces


def placed(file: FileDescriptorProto, text: bytes) -> list[Place]:
    """Everything protoc found, from the top; of two that start together the longer first."""
    lines = [0]
    for line in text.split(b"\n"):
        lines.append(lines[-1] + len(line) + 1)
    places = []
    for one in file.source_code_info.location:
        first, left, *rest = one.span
        last = rest[0] if len(rest) > 1 else first
        if one.path:
            start, end = lines[first] + left, lines[last] + rest[-1]
            places.append(Place(start, end, tuple(one.path), one.leading_comments))
    return sorted(places, key=lambda one: (one.start, -one.end))


def named(file: FileDescriptorProto) -> dict[tuple[int, ...], str]:
    """The full name of each message, enum and rpc of the file, by protobuf's path to it."""
    package = f"{file.package}." if file.package else ""
    names: dict[tuple[int, ...], str] = {(EXTENSIONS,): EXTEND}
    for at, message in enumerate(file.message_type):
        names[MESSAGES, at] = f"{package}{message.name}"
    for at, enum in enumerate(file.enum_type):
        names[ENUMS, at] = f"{package}{enum.name}"
    for at, service in enumerate(file.service):
        for place, method in enumerate(service.method):
            names[SERVICES, at, METHODS, place] = f"{package}{service.name}/{method.name}"
    return names


def options(text: bytes, places: list[Place]) -> list[tuple[Place, bytes]]:
    """Each place that sets options of the vendor's own, and the comment that goes there instead.

    A reader may want them; a call does not, and so needs no file that defines them.
    """
    out = []
    for at, one in enumerate(places):
        said = text[one.start : one.end]
        if said.startswith(b"option") and is_own(said):
            out.append((one, commented(said)))
        elif said.startswith(b"["):
            items = listed(text, one, places[at + 1 :])
            own = [item for item in items if is_own(item)]
            rest = [item for item in items if not is_own(item)]
            kept = b"[" + b", ".join(rest) + b"]" if rest else b""
            if own:
                out.append((one, kept + commented(b", ".join(own))))
    return out


def is_own(option: bytes) -> bool:
    """Whether an option is the vendor's: its name stands in brackets, protobuf's own does not."""
    return option.removeprefix(b"option").lstrip().startswith(b"(")


def listed(text: bytes, around: Place, places: list[Place]) -> list[bytes]:
    """The options between one pair of square brackets, each whole."""
    items = []
    after = around.start
    for one in places:
        if one.start >= around.end:
            break
        if one.start >= after:
            items.append(text[one.start : one.end])
            after = one.end
    return items


def commented(text: bytes) -> bytes:
    return b"".join(b"//" + line + b"\n" for line in text.splitlines())


def changed(text: bytes, piece: Place, options: list[tuple[Place, bytes]]) -> bytes:
    """The piece's text, with what goes instead of each of these places in it."""
    out = b""
    at = piece.start
    for place, instead in options:
        if at <= place.start < piece.end:
            out += text[at : place.start] + instead
            at = place.end
    return out + text[at : piece.end]
