"""What a SQL Server service needs: where it is, the schema's version and hash, and timeouts."""

from typing import Literal

from pydantic import AnyUrl, BaseModel

from vasishta.world.core.timeouts import Timeouts


class SqlserverConfig(BaseModel):
    model_config = {"frozen": True}

    tool: Literal["sqlserver"] = "sqlserver"
    #: The host, port and database, as 'mssql://db.example.com:1433/sales'; never a password.
    url: AnyUrl
    version: str
    hash: str
    timeouts: Timeouts = Timeouts()
