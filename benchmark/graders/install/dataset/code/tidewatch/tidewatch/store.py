"""Everything the service knows, kept in memory."""

from itertools import count

stations: dict[str, dict] = {}
readings: dict[int, dict] = {}
alerts: dict[int, dict] = {}
ids = count(1)
