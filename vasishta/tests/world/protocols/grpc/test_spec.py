"""A gRPC spec read: one document per method with its whole contract, and what is refused."""

import base64
import json

import pytest
from pydantic import JsonValue

from tests.world.protocols.grpc.notes import KEY, PUBLIC, compiled, spec
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.protocols.grpc.config import GrpcConfig
from vasishta.world.protocols.grpc.spec import describe
from vasishta.world.security.api.key import Key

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
    assert (echo["summary"], echo["description"]) == ("Say it back.", "Say it back. Word for word.")
    types = {"notes.Note": SHAPE}
    assert echo["api"] == {"tool": "grpc", "method": keys[0], "message": SHAPE, "types": types}
    assert (listed["summary"], listed["api"]["replies"]) == ("List", "many")
    assert join["api"]["message"] == [SHAPE]
    searchable = described.documents[0].searchable
    assert searchable.startswith("notes.Notes/Echo Say it back. Word for word. name size")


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
    assert "protoc" in refused(changed(descriptors=base64.b64encode(b"\xff\xff").decode())).message
    assert "nothing to call" in refused(changed(descriptors="")).message
    alone = compiled()[compiled().index(b"notes.proto") - 2 :]
    lone = b"\x0a" + varint(len(alone)) + alone
    assert "do not load" in refused(changed(descriptors=base64.b64encode(lone).decode())).message


def varint(number: int) -> bytes:
    out = bytearray()
    while number > 127:
        out.append(number & 127 | 128)
        number >>= 7
    return bytes([*out, number])
