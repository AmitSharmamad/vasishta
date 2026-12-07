"""The service: every part of the desk under /v1, behind the library's key."""

from fastapi import Depends, FastAPI

from shelfmark import settings
from shelfmark.routes import books, loans, members, reports
from shelfmark.security import keyed

app = FastAPI(
    title="Shelfmark",
    version="2.3.0",
    servers=[{"url": settings.PUBLIC_URL}],
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)

for part in (books, members, loans, reports):
    app.include_router(part.router, prefix="/v1", dependencies=[Depends(keyed)])


@app.get("/healthz", tags=["service"])
def healthy() -> dict:
    """Whether the service is up; it needs no key."""
    return {"ok": True}
