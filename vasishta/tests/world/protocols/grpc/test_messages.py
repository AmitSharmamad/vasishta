"""A message as protobuf's JSON writes it: every way it may be written, what is refused, replies."""

from pathlib import Path
from uuid import uuid4

import grpc
import pytest
from google.protobuf.json_format import MessageToDict
from google.protobuf.message_factory import GetMessageClass
from pydantic import HttpUrl, JsonValue

from vasishta.config import load
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.grpc.call import GrpcCall
from vasishta.world.protocols.grpc.checks import Prepared, check
from vasishta.world.protocols.grpc.config import GrpcConfig
from vasishta.world.protocols.grpc.result import GrpcResponse, read
from vasishta.world.protocols.grpc.send import Sent
from vasishta.world.security.api.public import Public
from vasishta.world.security.auth import Auth

#: One field of every kind, and a method for each of protobuf's own types as a whole request.
PROTO = """syntax = "proto3";
package t;
import "google/protobuf/any.proto";
import "google/protobuf/duration.proto";
import "google/protobuf/field_mask.proto";
import "google/protobuf/struct.proto";
import "google/protobuf/timestamp.proto";
import "google/protobuf/wrappers.proto";
enum Color { option allow_alias = true; NONE = 0; RED = 1; ROJO = 1; }
message Inner { string x = 1; }
message M {
  int32 i32 = 1; int64 i64 = 2; uint64 u64 = 3; double d = 4; bool b = 5; string s = 6;
  bytes raw = 7; Color color = 8; optional int32 maybe = 9; repeated int32 many = 10;
  map<int32, bool> flags = 11; oneof kind { string left = 12; Inner right = 13; }
  google.protobuf.Any any = 14; google.protobuf.Struct free = 15; google.protobuf.Value val = 16;
  google.protobuf.Timestamp at = 17; google.protobuf.Duration took = 18;
  google.protobuf.FieldMask mask = 19; google.protobuf.Int64Value boxed = 20;
  string named = 21 [json_name = "other"];
}
service S {
  rpc Go(M) returns (M); rpc Text(google.protobuf.StringValue) returns (M);
  rpc Time(google.protobuf.Timestamp) returns (M); rpc Mask(google.protobuf.FieldMask) returns (M);
  rpc Free(google.protobuf.Struct) returns (M); rpc List(google.protobuf.ListValue) returns (M);
  rpc Value(google.protobuf.Value) returns (M); rpc Whole(google.protobuf.Int64Value) returns (M);
  rpc Texts(stream google.protobuf.StringValue) returns (M);
}
"""
#: The older syntax, where a field may be required and a message extended.
PROTO2 = """syntax = "proto2";
package t;
message M { required string id = 1; extensions 100 to 199; }
extend M { optional string note = 100; }
service S { rpc Go(M) returns (M); }
"""
INNER: JsonValue = {"@type": "type.googleapis.com/t.Inner", "x": "in"}
LASTS: JsonValue = {"@type": "type.googleapis.com/google.protobuf.Duration", "value": "1.500s"}
#: What the agent may write, and the same as protobuf's own JSON writes it back.
WAYS: list[tuple[dict[str, JsonValue], dict[str, JsonValue]]] = [
    ({"i32": -1}, {"i32": -1}),
    ({"i32": "-1"}, {"i32": -1}),
    ({"i32": 1.0}, {"i32": 1}),
    ({"i64": 9007199254740993}, {"i64": "9007199254740993"}),
    ({"u64": "18446744073709551615"}, {"u64": "18446744073709551615"}),
    ({"d": "NaN"}, {"d": "NaN"}),
    ({"d": "-Infinity"}, {"d": "-Infinity"}),
    ({"b": True, "s": "é\n"}, {"b": True, "s": "é\n"}),
    ({"raw": "-_8"}, {"raw": "+/8="}),
    ({"color": "ROJO"}, {"color": "RED"}),
    ({"color": 7}, {"color": 7}),
    ({"maybe": 0}, {"maybe": 0}),
    ({"many": [1, "2"], "flags": {"-5": True}}, {"many": [1, 2], "flags": {"-5": True}}),
    ({"left": None, "right": {"x": "y"}}, {"right": {"x": "y"}}),
    ({"any": INNER}, {"any": INNER}),
    ({"any": LASTS}, {"any": LASTS}),
    ({"free": {"a": [None, "b"]}, "val": [True]}, {"free": {"a": [None, "b"]}, "val": [True]}),
    ({"at": "2026-01-31T10:00:00+01:00"}, {"at": "2026-01-31T09:00:00Z"}),
    ({"took": "-1.5s", "mask": "a,b.cD"}, {"took": "-1.500s", "mask": "a,b.cD"}),
    ({"boxed": 5, "other": "o"}, {"boxed": "5", "named": "o"}),
    ({"named": "o", "i32": None}, {"named": "o"}),
]
WHOLE: list[tuple[str, JsonValue, list[JsonValue]]] = [
    ("Text", "order-1", ["order-1"]),
    ("Time", "2026-01-31T10:00:00Z", ["2026-01-31T10:00:00Z"]),
    ("Mask", "a,b.cD", ["a,b.cD"]),
    ("Free", {"a": 1.5}, [{"a": 1.5}]),
    ("List", [1.5, "x"], [[1.5, "x"]]),
    ("Value", "x", ["x"]),
    ("Whole", 5, ["5"]),
    ("Texts", ["a", "b"], ["a", "b"]),
    ("Texts", [], []),
]
UNFIT: list[tuple[str, str, JsonValue]] = [
    (PROTO, "Go", {"nope": 1}),
    (PROTO, "Go", {"i32": 2147483648}),
    (PROTO, "Go", {"i32": 1.5}),
    (PROTO, "Go", {"left": "a", "right": {}}),
    (PROTO, "Go", {"s": "\ud83d"}),
    (PROTO, "Go", {"any": {"@type": "type.googleapis.com/t.Nope"}}),
    (PROTO, "Go", [{"s": "a"}]),
    (PROTO, "Go", ""),
    (PROTO, "Text", {"value": "order-1"}),
    (PROTO, "Whole", "many"),
    (PROTO, "Time", {"seconds": 5}),
    (PROTO2, "Go", {}),
]


def prepared(method: str, message: JsonValue, proto: str = PROTO) -> Prepared:
    given = {"service": "s", "method": f"t.S/{method}", "message": message}
    config = GrpcConfig(url=HttpUrl("https://t.example.test"), version="1", hash="h")
    auth = Auth(id=uuid4(), kind="api", config=Public(allowed_hosts=["t.example.test"]))
    return check(GrpcCall.model_validate(given), config, auth, proto)


def sent(ready: Prepared) -> list[JsonValue]:
    """The messages as they go out, read back as the method's type."""
    kind = GetMessageClass(ready.method.input_type)
    return [
        MessageToDict(
            kind.FromString(raw), preserving_proto_field_name=True, descriptor_pool=ready.pool
        )
        for raw in ready.messages
    ]


def answered(raw: bytes, folder: Path, proto: str = PROTO, secret: str = "") -> GrpcResponse:
    config = load().model_copy(update={"files": folder})
    ready = prepared("Go", {"id": "a"} if proto is PROTO2 else {}, proto)
    return read(Sent([], [raw], [], grpc.StatusCode.OK, "", 1), ready, [secret], config, 16_000)


@pytest.mark.parametrize(("written", "back"), WAYS)
def test_each_way_protobufs_json_writes_a_value_is_taken(
    written: dict[str, JsonValue], back: dict[str, JsonValue]
) -> None:
    assert sent(prepared("Go", written)) == [back]


@pytest.mark.parametrize(("method", "written", "back"), WHOLE)
def test_one_of_protobufs_own_types_can_be_the_whole_request(
    method: str, written: JsonValue, back: list[JsonValue]
) -> None:
    assert sent(prepared(method, written)) == back


@pytest.mark.parametrize(("proto", "method", "message"), UNFIT)
def test_a_message_that_does_not_fit_is_refused_and_nothing_is_thrown(
    proto: str, method: str, message: JsonValue
) -> None:
    with pytest.raises(Refused) as refused:
        prepared(method, message, proto)
    assert refused.value.refusal is Refusal.MALFORMED_CALL


def test_an_extension_goes_out_and_comes_back(folder: Path) -> None:
    message: JsonValue = {"id": "a", "[t.note]": "x"}
    ready = prepared("Go", message, PROTO2)
    assert answered(ready.messages[0], folder, PROTO2).body == message


def test_a_reply_that_json_cannot_show_comes_back_as_its_bytes_without_the_secret(
    folder: Path,
) -> None:
    unknown = b"\n\x0ex.test/t.Other\x12\x03shh"
    raw = b"\x32\x02ok" + b"\x72" + bytes([len(unknown)]) + unknown
    response = answered(raw, folder, PROTO, "shh")
    assert response.status == "OK"
    assert isinstance(response.body, dict)
    assert response.body["name"] == "t.M.binpb"
    (file,) = folder.iterdir()
    assert file.read_bytes() == raw.replace(b"shh", b"***")
