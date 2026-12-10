"""A ClickHouse call as the agent writes it: a service by name, one statement, and its values."""

from pydantic import BaseModel, Field

Scalar = bool | int | float | str | None


class ClickhouseCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service to call, by name.")
    statement: str = Field(
        description="One SQL statement, as ClickHouse writes it, with each value named and typed "
        "in braces: 'SELECT title FROM app.tasks WHERE id = {id:UInt64}'."
    )
    params: dict[str, Scalar] = Field(
        default_factory=dict,
        description="Each value by the name it has in the braces: {'id': 7}. null is NULL, for "
        "a Nullable type.",
    )
