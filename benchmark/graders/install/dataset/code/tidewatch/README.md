# Tidewatch

Tide gauges along a coast, as an HTTP API: the stations, the water heights they measure, the predicted tides, and alerts when the water rises.

It is served at `https://tidewatch.example`. Every call signs in with HTTP Basic: a harbour office's user name and its password.

## Run it

```bash
pip install -r requirements.txt
TIDEWATCH_USERS=harbour:change-me flask --app wsgi run --port 8080
```

Everything is kept in memory and is gone when the process stops.
