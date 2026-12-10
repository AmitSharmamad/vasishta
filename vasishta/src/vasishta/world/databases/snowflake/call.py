"""A Snowflake call as the agent writes it: a service by name, one statement, and its values."""

from pydantic import BaseModel, Field

Scalar = bool | int | float | str | None


class SnowflakeCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service to call, by name.")
    statement: str = Field(
        description="One SQL statement, run as written, with a ? for each value: "
        "'SELECT title FROM shop.public.orders WHERE id = ?'. Name a table with its database "
        "and schema; the user's own warehouse, database and schema apply otherwise."
    )
    params: list[Scalar] = Field(
        default_factory=list,
        description="One value per ? in the statement, in order. A date, a time or a number "
        "longer than a float goes as a string.",
    )
