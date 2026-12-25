"""The part of a vendor's .proto that one method uses: its rpc, and the types it leads to."""

from google.protobuf.descriptor import Descriptor, EnumDescriptor, MethodDescriptor

from vasishta.world.protocols.grpc.pieces import Piece

Kind = Descriptor | EnumDescriptor

#: protobuf's type that holds any other.
ANY = "google.protobuf.Any"


def part(files: dict[str, list[Piece]], method: MethodDescriptor, key: str) -> dict[str, str]:
    """The files the method needs, with only what it uses; they compile alone to the same types.

    The files are in the order they import each other; one of protobuf's own has no pieces.
    """
    wanted = {key} | names(files, reached([method.input_type, method.output_type]))
    needed: dict[str, str] = {}
    imports: list[str] = []
    for path, pieces in files.items():
        if any(piece.name in wanted for piece in pieces):
            kept = [one.text for one in pieces if not one.name or one.name in wanted]
            needed[path] = "\n".join(kept + imports)
        if path in needed or not pieces:
            imports.append(f'import "{path}";')
    return needed


def names(files: dict[str, list[Piece]], used: dict[str, Kind]) -> set[str]:
    """The types used; or every one, where a type used may hold one that the .proto cannot name."""
    if not any(holds_any(kind) for kind in used.values()):
        return set(used)
    every: set[str] = set()
    for pieces in files.values():
        every.update(one.name for one in pieces if one.name and "/" not in one.name)
    return every


def holds_any(kind: Kind) -> bool:
    return isinstance(kind, Descriptor) and (kind.full_name == ANY or kind.is_extendable)


def reached(first: list[Descriptor]) -> dict[str, Kind]:
    """These types and all that their fields lead to, by name, each as the outermost it is in."""
    found: dict[str, Kind] = {}
    waiting: list[Kind] = list(first)
    while waiting:
        kind = waiting.pop()
        while kind.containing_type is not None:
            kind = kind.containing_type
        if kind.full_name not in found:
            found[kind.full_name] = kind
            waiting += made_of(kind)
    return found


def made_of(kind: Kind) -> list[Kind]:
    """The types a message names: of its fields, of what it extends, and in the messages in it."""
    if isinstance(kind, EnumDescriptor):
        return []
    found: list[Kind] = []
    for field in [*kind.fields, *kind.extensions]:
        types = (field.message_type, field.enum_type, field.containing_type)
        found += [one for one in types if one is not None]
    for inner in kind.nested_types:
        found += made_of(inner)
    return found
