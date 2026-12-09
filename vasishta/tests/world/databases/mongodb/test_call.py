"""A command as it is written: its keys kept as given, and what is not a command refused."""

import json

import pytest
from bson import SON, encode
from pydantic import JsonValue, ValidationError

from vasishta.world.databases.mongodb.call import MongodbCall, decoded


def call(command: object) -> MongodbCall:
    return MongodbCall.model_validate({"service": "shop", "command": command})


def test_the_keys_keep_their_order_from_the_model_to_the_wire() -> None:
    given = {"find": "tasks", "sort": {"z": 1, "a": -1}, "filter": {"b": 1, "a": 2}, "batchSize": 1}
    asked = MongodbCall.model_validate_json(json.dumps({"service": "shop", "command": given}))
    again = MongodbCall.model_validate(asked.model_dump())
    assert encode(decoded(again.command)) == encode(SON(given.items()))


def test_no_key_beside_a_regex_or_a_reference_is_dropped() -> None:
    title: dict[str, JsonValue] = {"$regex": "^a", "$options": "i", "$ne": "ab"}
    owner: dict[str, JsonValue] = {"more": 1, "$ref": "users", "$id": 7}
    command: dict[str, JsonValue] = {"find": "tasks", "filter": {"title": title, "owner": owner}}
    assert decoded(command) == command


@pytest.mark.parametrize(
    ("command", "said"),
    [
        ({}, "first key"),
        ({"$oid": "6b18740abb1d0e182249d4fe"}, "first key"),
        ({"find": "t", "filter": {"_id": {"$oid": "12"}}}, "'12' is not a valid ObjectId"),
        ({"find": "t", "filter": {"at": {"$date": "soon"}}}, "soon"),
        ({"find": "t", "filter": {"n": {"$numberDecimal": "x"}}}, "not Extended JSON"),
        ({"find": "t", "filter": {"n": {"$binary": {}}}}, "base64"),
        ({"find": "t", "filter": {"n": 2**64}}, "8-byte"),
        ({"find": "t", "filter": {"a\0b": 1}}, "NULL byte"),
        ("find", "dict"),
    ],
)
def test_what_is_not_a_command_is_refused_by_what_is_wrong(command: object, said: str) -> None:
    with pytest.raises(ValidationError, match="command") as refused:
        call(command)
    assert said in str(refused.value)
