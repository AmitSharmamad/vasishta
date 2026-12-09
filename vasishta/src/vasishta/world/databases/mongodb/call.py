"""A MongoDB call as the agent writes it: a service by name, and one database command."""

import json

from bson import encode, json_util
from bson.codec_options import DatetimeConversion
from bson.errors import BSONError
from pydantic import BaseModel, Field, JsonValue, field_validator

#: A command or a document in MongoDB's Extended JSON.
Extended = dict[str, JsonValue]

#: Plain numbers as JSON has them, and a date outside the years Python knows still a date.
JSON = json_util.JSONOptions(
    json_mode=json_util.JSONMode.RELAXED, datetime_conversion=DatetimeConversion.DATETIME_MS
)
#: What the driver would read as a value of its own and drop the keys beside it, so that a filter
#: of $regex and $ne would lose the $ne; as plain keys they mean the same to the server.
PLAIN = frozenset({"$regex", "$ref"})


def typed(found: dict[str, object]) -> object:
    """An object as the value Extended JSON writes by it, {'$oid': ...} an id; others as is."""
    return found if PLAIN & set(found) else json_util.object_hook(found, JSON)


def decoded(command: Extended) -> dict[str, object]:
    """The command as the driver takes it, its keys in the order they were given."""
    made = json.loads(json.dumps(command), object_hook=typed)
    if not isinstance(made, dict) or not made:
        message = "a command is an object whose first key is the command's name"
        raise ValueError(message)
    return made


class MongodbCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service to call, by name.")
    command: Extended = Field(
        description="One database command as a JSON object, its name the first key: {'find': "
        "'tasks', 'filter': {'done': false}, 'limit': 20}; an aggregate also takes 'cursor': {}. "
        "Values JSON has no form for are in MongoDB Extended JSON: {'$oid': '...'}, {'$date': "
        "'2026-01-31T10:00:00Z'}, {'$numberDecimal': '9.99'}."
    )
    database: str | None = Field(
        default=None,
        description="The database to run it in; left out, the one the connection string names. "
        "A command on the whole server, as listDatabases, runs in 'admin'.",
    )

    @field_validator("command")
    @classmethod
    def sendable(cls, command: Extended) -> Extended:
        """The command as it was given, once MongoDB can hold every value in it."""
        try:
            encode(decoded(command))
        except (BSONError, TypeError, KeyError, ArithmeticError) as error:
            message = f"the command is not Extended JSON: {error}"
            raise ValueError(message) from error
        return command
