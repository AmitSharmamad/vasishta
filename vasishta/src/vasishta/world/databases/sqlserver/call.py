"""A SQL Server call as the agent writes it: a service by name, one statement, and its values."""

from pydantic import BaseModel, Field

Scalar = bool | int | float | str | None


class SqlserverCall(BaseModel):
    model_config = {"frozen": True, "extra": "forbid"}

    service: str = Field(description="The installed service to call, by name.")
    statement: str = Field(
        description="T-SQL, run as written, with a ? for each value: "
        "'SELECT title FROM dbo.tasks WHERE id = ?'."
    )
    params: list[Scalar] = Field(
        default_factory=list,
        description="One value per ? in the statement, in order. Bytes are written in the "
        "statement itself, as 0x00ff.",
    )
