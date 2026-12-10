"""A MySQL call as the agent writes it: a service by name, one statement, and its values."""

from pydantic import BaseModel, Field

Scalar = bool | int | float | str | None


class MysqlCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service to call, by name.")
    statement: str = Field(
        description="One SQL statement, as MySQL writes it, with %s for each value: "
        "'SELECT title FROM shop.tasks WHERE id = %s'. Where there are values, a % of the "
        "statement's own is written %%."
    )
    params: list[Scalar] = Field(
        default_factory=list,
        description="One value for each %s, in order. Bytes are written in the statement itself, "
        "as x'00ff'.",
    )
