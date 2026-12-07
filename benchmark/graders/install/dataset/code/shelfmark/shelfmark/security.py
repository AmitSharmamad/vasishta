"""The one check on every call: the library's key in its header."""

from fastapi import HTTPException, Security
from fastapi.security import APIKeyHeader

from shelfmark import settings

header = APIKeyHeader(name=settings.KEY_HEADER)


def keyed(given: str = Security(header)) -> None:
    """Refuse a call whose key is not the library's."""
    if not settings.KEY or given != settings.KEY:
        raise HTTPException(status_code=401, detail="the key is not the library's")
