"""A BigQuery call as the agent writes it: a service by name, one statement, and its values."""

from pydantic import BaseModel, Field

Scalar = bool | int | float | str | None


class Param(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    name: str = Field(description="Its name in the statement, without the @: 'id'.")
    type: str = Field(
        description="Its GoogleSQL type: 'INT64', 'FLOAT64', 'NUMERIC', 'BOOL', 'STRING', "
        "'BYTES', 'DATE', 'DATETIME', 'TIME', 'TIMESTAMP' or 'JSON'."
    )
    value: Scalar = Field(
        description="The value; none is NULL. A number, a date or a time may be its text, "
        "bytes are base64."
    )


class BigqueryCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service to call, by name.")
    statement: str = Field(
        description="One GoogleSQL statement, run as written, with @name for each value: "
        "'SELECT title FROM shop.orders WHERE id = @id'. Name a table with its dataset."
    )
    params: list[Param] = Field(
        default_factory=list, description="One value for each @name in the statement."
    )
