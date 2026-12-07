# Shelfmark

The lending desk of a small library, as an HTTP API: the books on the shelves, the members, and who has borrowed what.

It is served at `https://api.shelfmark.example`. Every call but the health check carries the library's key in the `X-Shelfmark-Key` header.

## Run it

```bash
pip install -e .
SHELFMARK_KEY=change-me uvicorn shelfmark.main:app --port 8080
```

Everything is kept in memory and is gone when the process stops.
