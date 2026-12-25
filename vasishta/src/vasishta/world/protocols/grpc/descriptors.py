"""A .proto text compiled and cut into one document per method, each the contract a call needs."""

from pathlib import Path
from tempfile import TemporaryDirectory

import grpc_tools
from google.protobuf.descriptor import Descriptor, FieldDescriptor, MethodDescriptor
from google.protobuf.descriptor_pb2 import FileDescriptorProto, FileDescriptorSet
from google.protobuf.descriptor_pool import DescriptorPool
from google.protobuf.message import DecodeError
from grpc_tools import protoc
from pydantic import BaseModel, JsonValue, TypeAdapter, ValidationError

from vasishta.world.core.described import Document
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.grpc.part import part
from vasishta.world.protocols.grpc.pieces import METHODS, SERVICES, taken

WORDS = {
    FieldDescriptor.TYPE_INT32: "integer",
    FieldDescriptor.TYPE_INT64: "integer",
    FieldDescriptor.TYPE_UINT32: "integer",
    FieldDescriptor.TYPE_UINT64: "integer",
    FieldDescriptor.TYPE_SINT32: "integer",
    FieldDescriptor.TYPE_SINT64: "integer",
    FieldDescriptor.TYPE_FIXED32: "integer",
    FieldDescriptor.TYPE_FIXED64: "integer",
    FieldDescriptor.TYPE_SFIXED32: "integer",
    FieldDescriptor.TYPE_SFIXED64: "integer",
    FieldDescriptor.TYPE_DOUBLE: "number",
    FieldDescriptor.TYPE_FLOAT: "number",
    FieldDescriptor.TYPE_BOOL: "boolean",
    FieldDescriptor.TYPE_STRING: "string",
    FieldDescriptor.TYPE_BYTES: "base64",
}
#: protobuf's own types that its JSON form writes as something other than their fields.
KNOWN: dict[str, JsonValue] = {
    "google.protobuf.Timestamp": "timestamp",
    "google.protobuf.Duration": "duration, as '1.5s'",
    "google.protobuf.FieldMask": "field names, joined by commas",
    "google.protobuf.Struct": {},
    "google.protobuf.Value": "any",
    "google.protobuf.ListValue": ["any"],
    "google.protobuf.Any": {"@type": "string"},
    "google.protobuf.BoolValue": "boolean",
    "google.protobuf.StringValue": "string",
    "google.protobuf.BytesValue": "base64",
    "google.protobuf.Int32Value": "integer",
    "google.protobuf.Int64Value": "integer",
    "google.protobuf.UInt32Value": "integer",
    "google.protobuf.UInt64Value": "integer",
    "google.protobuf.FloatValue": "number",
    "google.protobuf.DoubleValue": "number",
}
#: protobuf's own .proto files, which a vendor's file imports, as grpc_tools ships them.
INCLUDE = Path(grpc_tools.__path__[0]) / "_proto"
#: The vendor's .proto as it is: the text of one file, or of each by the path it is imported by.
Proto = str | dict[str, str]
PROTO = TypeAdapter[Proto](Proto)
#: The path one text is compiled under; a document's key names the method, not the file.
FILE = "service.proto"


class Content(BaseModel):
    """What a document holds for the agent: the words and the call shape, as JSON in the row."""

    model_config = {"frozen": True}

    summary: str
    description: str
    api: dict[str, JsonValue]


def compiled(proto: Proto) -> FileDescriptorSet:
    """The .proto as protoc compiles it, with imports and comments; a bad text refuses."""
    texts = {FILE: proto} if isinstance(proto, str) else proto
    with TemporaryDirectory() as made:
        folder = Path(made).resolve()
        written = folder / "descriptors"
        files = [put(folder, path, text) for path, text in texts.items()]
        flags = ["--include_imports", "--include_source_info", f"--descriptor_set_out={written}"]
        if protoc.main(["protoc", f"-I{folder}", f"-I{INCLUDE}", *flags, *files]) != 0:
            raise Refused(Refusal.PAYLOAD_INVALID, "the .proto text does not compile")
        return parse(written.read_bytes())


def put(folder: Path, path: str, text: str) -> str:
    """The text written where an import of this path finds it; a path out of the folder refuses."""
    try:
        file = (folder / path).resolve()
        file.relative_to(folder)
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text)
    except (OSError, ValueError) as error:
        raise Refused(Refusal.PAYLOAD_INVALID, f"{path!r} is no path of a .proto file") from error
    return str(file)


def source(document: Document) -> Proto:
    """The .proto a method's document carries; one written without it refuses."""
    try:
        return PROTO.validate_python(Content.model_validate_json(document.content).api.get("proto"))
    except ValidationError as error:
        message = f"{document.key} carries no .proto text: install the service again"
        raise Refused(Refusal.PAYLOAD_INVALID, message) from error


def parse(raw: bytes) -> FileDescriptorSet:
    try:
        return FileDescriptorSet.FromString(raw)
    except DecodeError as error:
        message = f"the descriptors are not what protoc writes: {error}"
        raise Refused(Refusal.PAYLOAD_INVALID, message) from error


def pooled(files: FileDescriptorSet) -> DescriptorPool:
    """Every type and service of the files, in a pool of their own; a missing import refuses."""
    pool = DescriptorPool()
    try:
        for file in files.file:
            pool.Add(file)
    except TypeError as error:
        raise Refused(Refusal.PAYLOAD_INVALID, f"the descriptors do not load: {error}") from error
    return pool


def kind(field: FieldDescriptor) -> JsonValue:
    """One value of the field: a type word, an enum's names, or the message type's name."""
    if field.enum_type is not None:
        return [value.name for value in field.enum_type.values]
    if field.message_type is not None:
        name = field.message_type.full_name
        return KNOWN.get(name, name)
    return WORDS[field.type]


def mapped(field: FieldDescriptor) -> FieldDescriptor | None:
    """What a map holds under each key; none for a field that is not a map."""
    inner = field.message_type
    if inner is None or not inner.GetOptions().map_entry:
        return None
    return inner.fields_by_name["value"]


def shape(field: FieldDescriptor) -> JsonValue:
    held = mapped(field)
    if held is not None:
        return {"[key]": kind(held)}
    return [kind(field)] if field.is_repeated else kind(field)


def whole(message: Descriptor) -> JsonValue:
    """A message as a call writes it: its fields, or the JSON one of protobuf's own types is."""
    return KNOWN[message.full_name] if message.full_name in KNOWN else fields(message)


def fields(message: Descriptor) -> dict[str, JsonValue]:
    return {f.name if f.is_required else f"{f.name}?": shape(f) for f in message.fields}


def types(message: Descriptor) -> dict[str, JsonValue]:
    """Each message type the request reaches, spelled once, so one that holds itself ends."""
    found: dict[str, JsonValue] = {}
    stack = [message]
    while stack:
        for field in stack.pop().fields:
            inner = field.message_type
            if inner is None or inner.full_name in KNOWN or inner.full_name in found:
                continue
            if mapped(field) is None:
                found[inner.full_name] = fields(inner)
            stack.append(inner)
    return found


def contract(method: MethodDescriptor, key: str) -> dict[str, JsonValue]:
    """The tool, the method and the message's shape; a list where the method takes many."""
    message = whole(method.input_type)
    api: dict[str, JsonValue] = {
        "tool": "grpc",
        "method": key,
        "message": [message] if method.client_streaming else message,
    }
    reached = types(method.input_type)
    if reached:
        api["types"] = reached
    if method.server_streaming:
        api["replies"] = "many"
    return api


def document(method: MethodDescriptor, key: str, comment: str, proto: Proto) -> Document:
    """The method's contract and the .proto the call is compiled from when it is sent."""
    description = " ".join(comment.split())
    summary = comment.strip().partition("\n")[0].strip() or method.name
    api = {**contract(method, key), "proto": proto}
    content = Content(summary=summary, description=description, api=api)
    names = [field.name for field in method.input_type.fields]
    searchable = " ".join(part for part in [key, description, *names] if part)
    return Document(key=key, searchable=searchable, content=content.model_dump_json())


def comments(file: FileDescriptorProto) -> dict[tuple[int, ...], str]:
    """What the vendor wrote above each part of the file, by the part's place in it."""
    return {tuple(one.path): one.leading_comments for one in file.source_code_info.location}


def cut(files: FileDescriptorSet, proto: Proto) -> list[Document]:
    """One document per method, in the files' order, each with its part of the .proto."""
    pool = pooled(files)
    texts = {FILE: proto} if isinstance(proto, str) else proto
    pieces = {
        file.name: taken(file, texts[file.name]) if file.name in texts else []
        for file in files.file
    }
    documents: list[Document] = []
    for file in files.file:
        said = comments(file)
        for at, declared in enumerate(file.service):
            name = f"{file.package}.{declared.name}" if file.package else declared.name
            for place, method in enumerate(pool.FindServiceByName(name).methods):
                key = f"{name}/{method.name}"
                own = part(pieces, method, key)
                comment = said.get((SERVICES, at, METHODS, place), "")
                documents.append(
                    document(method, key, comment, own[FILE] if isinstance(proto, str) else own)
                )
    if not documents:
        raise Refused(Refusal.PAYLOAD_INVALID, "the descriptors have no service; nothing to call")
    return documents
