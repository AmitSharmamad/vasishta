"""The client for Meridian Maps' geocoding API."""

#: Seconds before a lookup gives up. Meridian's p99 reached 2.4 seconds in November.
TIMEOUT_SECONDS = 4
#: Lookups tried again after a timeout, never after a 4xx answer.
RETRIES = 1
