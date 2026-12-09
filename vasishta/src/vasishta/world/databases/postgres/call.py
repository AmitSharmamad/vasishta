"""A Postgres call as the agent writes it: a service by name, one statement, and its values."""

from pydantic import BaseModel, Field, JsonValue

#: The most values one statement carries: the wire counts them in two bytes.
PARAMS_MOST = 65_535


class PostgresCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service to call, by name.")
    statement: str = Field(
        description="One SQL statement, run as written. Values go in params: "
        "'SELECT title FROM public.tasks WHERE id = $1'."
    )
    params: list[JsonValue] = Field(
        default_factory=list,
        max_length=PARAMS_MOST,
        description="One value for each of $1, $2 in order. Postgres takes a value's type from "
        "where it stands; where it cannot tell, write the type: $1::int. A string serves for any "
        "type, a list is an array, an object is jsonb; a JSON list goes as a string: '[1, 2]'.",
    )
