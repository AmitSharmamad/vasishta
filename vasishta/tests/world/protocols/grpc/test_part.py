"""What of a vendor's .proto a method's document carries, and the contract of its request."""

import json

import pytest
from pydantic import JsonValue

from tests.world.protocols.grpc.notes import PUBLIC
from vasishta.world.protocols.grpc.descriptors import PROTO, Proto
from vasishta.world.protocols.grpc.spec import describe

RULES = """syntax = "proto3";
package house;
import "google/protobuf/descriptor.proto";
message Rule { string text = 1; }
extend google.protobuf.FieldOptions { Rule rule = 50001; }
extend google.protobuf.MethodOptions { string note = 50002; }
"""
PAINT = """// Paints of the house.
syntax = "proto3"; package paint;
import "house/rules.proto";
message Brush { int32 size = 1; } message Lid { Can.Kind kind = 1; }
// A can of paint.
message Can {
\tstring name = 1 [(house.rule) = { text: "short" }, deprecated = true]; // é
\tLid lid = 2 [(house.rule).text = "tight"];
\tenum Kind { DRY = 0; WET = 1; }
}
service Paint {
  // Mix two into one.
  rpc Mix(stream Can) returns (Can) { option (house.note) = "slow"; }
  rpc Clean(Brush) returns (Brush);
}
"""
MIX = """// Paints of the house.
syntax = "proto3";
package paint;
message Lid { Can.Kind kind = 1; }
// A can of paint.
message Can {
        string name = 1 [deprecated = true]//(house.rule) = { text: "short" }
; // é
        Lid lid = 2 //(house.rule).text = "tight"
;
        enum Kind { DRY = 0; WET = 1; }
}
service Paint {
// Mix two into one.
rpc Mix(stream Can) returns (Can) { //option (house.note) = "slow";
 }
}
import "google/protobuf/descriptor.proto";"""
CLEAN = """// Paints of the house.
syntax = "proto3";
package paint;
message Brush { int32 size = 1; }
service Paint {
rpc Clean(Brush) returns (Brush);
}
import "google/protobuf/descriptor.proto";"""
#: Requests that may hold a type they do not name: anything, or in the older syntax an extension.
OPEN = """syntax = "proto2";
package box;
import "google/protobuf/any.proto";
message Box { optional google.protobuf.Any held = 1; }
message Tag { extensions 100 to 199; }
message Ball { optional string colour = 1; }
extend Tag { optional Ball ball = 100; }
message Shelf { extend Tag { optional string note = 101; } }
service Boxes {
  rpc Put(Box) returns (Box); rpc Mark(Tag) returns (Tag); rpc Tidy(Shelf) returns (Shelf);
}
"""
#: One of protobuf's own types as a whole request, and what the contract says of it.
WHOLE: list[tuple[str, JsonValue]] = [
    ("Struct", {}),
    ("StringValue", "string"),
    ("Timestamp", "timestamp"),
    ("FieldMask", "field names, joined by commas"),
    ("ListValue", ["any"]),
    ("Any", {"@type": "string"}),
    ("Empty", {}),
]
IMPORTS = "".join(
    f'import "google/protobuf/{name}.proto";'
    for name in ("any", "empty", "field_mask", "struct", "timestamp", "wrappers")
)


def apis(proto: Proto) -> dict[str, dict[str, JsonValue]]:
    """Each method's document by its key: what the agent reads and the call is compiled from."""
    spec = {"url": "https://a.example.test", "version": "1", "auth": PUBLIC, "proto": proto}
    return {one.key: json.loads(one.content)["api"] for one in describe(json.dumps(spec)).documents}


def test_a_document_carries_its_rpc_and_types_as_written_and_a_vendors_options_as_comments() -> (
    None
):
    held = apis({"house/rules.proto": RULES, "paint.proto": PAINT})
    assert held["paint.Paint/Mix"]["proto"] == {"paint.proto": MIX}
    assert held["paint.Paint/Clean"]["proto"] == {"paint.proto": CLEAN}


def test_what_a_document_carries_is_a_whole_proto_by_itself() -> None:
    held = apis({"house/rules.proto": RULES, "paint.proto": PAINT}) | apis(OPEN)
    assert len(held) == len(("Mix", "Clean", "Put", "Mark", "Tidy"))
    for key, api in held.items():
        assert apis(PROTO.validate_python(api["proto"])) == {key: api}


def test_every_type_stays_where_a_request_may_hold_one_it_does_not_name() -> None:
    for api in apis(OPEN).values():
        proto = str(api["proto"])
        assert "message Ball" in proto
        assert "extend Tag" in proto


@pytest.mark.parametrize(("kind", "contract"), WHOLE)
def test_the_contract_of_a_request_that_is_one_of_protobufs_own_types(
    kind: str, contract: JsonValue
) -> None:
    service = f"service S {{ rpc Go(google.protobuf.{kind}) returns (google.protobuf.Empty); }}"
    held = apis(f'syntax = "proto3"; package t; {IMPORTS} {service}')
    assert held["t.S/Go"]["message"] == contract
