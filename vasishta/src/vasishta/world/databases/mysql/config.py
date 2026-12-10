"""What a MySQL service needs: where it is, the version and hash of its spec, and timeouts."""

from typing import Literal

from pydantic import AnyUrl, BaseModel

from vasishta.world.core.timeouts import Timeouts


class MysqlConfig(BaseModel):
    model_config = {"frozen": True}

    tool: Literal["mysql"] = "mysql"
    #: Where the database is, as mysql://host:port/database; MySQL's own port where none is named.
    url: AnyUrl
    version: str
    hash: str
    timeouts: Timeouts = Timeouts()
