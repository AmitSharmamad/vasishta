# Almanac

The facts of the calendar and the sky, as an HTTP API: sunrise and sunset, the moon, public holidays, the time in another zone, and working days between two dates.

It is served at `https://api.almanac.example`. It is open: no key and no sign-in.

## Run it

```bash
go run . -listen :8080
```

It keeps nothing: every answer is worked out from what the call gives.
