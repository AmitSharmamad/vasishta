"""A gRPC spec read: one document per method with its whole contract, and what is refused."""

import json
from pathlib import Path
from uuid import uuid4

import pytest
from pydantic import HttpUrl, JsonValue

from tests.world.protocols.grpc.notes import KEY, PUBLIC, proto, spec
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.grpc.call import GrpcCall
from vasishta.world.protocols.grpc.checks import check
from vasishta.world.protocols.grpc.config import GrpcConfig
from vasishta.world.protocols.grpc.result import kept
from vasishta.world.protocols.grpc.spec import describe
from vasishta.world.security.api.key import Key
from vasishta.world.security.auth import Auth
from vasishta.world.security.webhook.token import Token

URL = "https://notes.example.test:8443"
SHAPE: JsonValue = {
    "name?": "string",
    "size?": "integer",
    "color?": ["NONE", "RED"],
    "raw_data?": "base64",
    "at?": "timestamp",
    "free?": {},
    "kids?": ["notes.Note"],
    "parts?": ["base64"],
    "named?": {"[key]": "notes.Note"},
}


def changed(**parts: object) -> str:
    return json.dumps({**json.loads(spec(URL, PUBLIC)), **parts})


def refused(text: str) -> Refused:
    with pytest.raises(Refused) as raised:
        describe(text)
    assert raised.value.refusal is Refusal.PAYLOAD_INVALID
    return raised.value


def test_each_method_is_a_document_and_a_type_that_holds_itself_is_spelled_once() -> None:
    described = describe(spec(URL, KEY).decode())
    keys = ["notes.Notes/Echo", "notes.Notes/List", "notes.Notes/Join", "notes.Notes/Chat"]
    assert [one.key for one in described.documents] == keys
    echo, listed, join, _ = [json.loads(one.content) for one in described.documents]
    assert "rpc Echo" in echo["api"].pop("proto")
    assert (echo["summary"], echo["description"]) == ("Say it back.", "Say it back. Word for word.")
    types = {"notes.Note": SHAPE}
    api = {"tool": "grpc", "method": keys[0], "message": SHAPE, "types": types}
    assert echo["api"] == api
    assert (listed["summary"], listed["api"]["replies"]) == ("List", "many")
    assert join["api"]["message"] == [SHAPE]
    searchable = described.documents[0].searchable
    assert searchable.startswith("notes.Notes/Echo Say it back. Word for word. name size")


def test_a_vendor_may_give_several_files_each_by_the_path_it_is_imported_by() -> None:
    types = 'syntax = "proto3"; package kinds.v1; message Color { string name = 1; }'
    service = """syntax = "proto3";
    package paint;
    import "kinds/v1/color.proto";
    service Paint { rpc Mix(stream kinds.v1.Color) returns (kinds.v1.Color); }
    """
    files = {"paint.proto": service, "kinds/v1/color.proto": types}
    (mix,) = describe(changed(proto=files)).documents
    api = json.loads(mix.content)["api"]
    assert (mix.key, api["message"]) == ("paint.Paint/Mix", [{"name?": "string"}])
    assert "does not compile" in refused(changed(proto={"paint.proto": service})).message


def test_a_path_that_leads_out_of_its_folder_is_refused(folder: Path) -> None:
    outside = folder / "outside.proto"
    for path in (str(outside), "../../outside.proto", "", "a\0b"):
        assert "no path of a .proto file" in refused(changed(proto={path: proto()})).message
    assert not outside.exists()


def test_the_config_is_the_url_and_calls_are_bound_to_its_host_whatever_the_file_says() -> None:
    wide = {**KEY, "allowed_hosts": ["evil.example.test"]}
    described = describe(changed(auth=wide))
    assert isinstance(described.config, GrpcConfig)
    assert str(described.config.url).rstrip("/") == URL
    assert isinstance(described.auth, Key)
    assert described.auth.allowed_hosts == ["notes.example.test"]


def test_a_scheme_metadata_cannot_carry_is_refused() -> None:
    assert "no query" in refused(changed(auth={**KEY, "place": "query"})).message
    aws = {"type": "signed", "algorithm": "aws_sigv4", "region": "r", "service": "s"}
    assert "signed" in refused(changed(auth=aws)).message
    token = {"type": "connection"}
    assert "does not call an API" in refused(changed(auth=token)).message


def test_a_spec_that_is_not_one_is_refused_by_what_is_wrong() -> None:
    assert "JSON" in refused("syntax = 'proto3';").message
    assert "url" in refused(changed(url="notes")).message
    assert "does not compile" in refused(changed(proto="message {")).message
    assert "nothing to call" in refused(changed(proto='syntax = "proto3";')).message


def test_metadata_is_kept_bytes_as_base64_repeats_joined_and_no_secret_echoed() -> None:
    given: list[tuple[str, str | bytes]] = [
        ("a", "1"),
        ("a", "2"),
        ("trace-bin", b"x"),
        ("echo", "token shh"),
        ("echo-bin", b"token shh"),
    ]
    assert kept(given, ["shh"]) == {"a": "1, 2", "trace-bin": "eA=="}


def test_a_service_with_no_way_to_be_called_is_refused() -> None:
    config = GrpcConfig(url=HttpUrl(URL), version="1", hash="h")
    asked = GrpcCall(service="notes", method="notes.Notes/Echo", message={"name": "a"})
    unproven = Auth(id=uuid4(), kind="api", config=Token(header="X"))
    with pytest.raises(Refused, match="no way to be called"):
        check(asked, config, unproven, proto())
