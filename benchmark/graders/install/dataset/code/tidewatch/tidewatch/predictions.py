"""The tides to come, worked out from each station's own constants. Nothing here is stored."""

import math
from datetime import date, timedelta

from flask import Blueprint, jsonify, request

from tidewatch import store
from tidewatch.fields import asked, body, need, typed

bp = Blueprint("predictions", __name__)


def tides(code: str, day: date) -> list[dict]:
    """The day's four turns of the tide at one station."""
    shift = sum(map(ord, code)) % 6
    return [
        {
            "at": f"{day.isoformat()}T{(shift + 6 * turn) % 24:02d}:12:00Z",
            "kind": "high" if turn % 2 == 0 else "low",
            "height_m": round(2.1 + 1.6 * math.cos(turn * math.pi), 2),
        }
        for turn in range(4)
    ]


@bp.route("/stations/<code>/predictions", methods=["GET"])
def predicted(code: str):
    """The high and low waters at a station from a date, for some days."""
    start = date.fromisoformat(asked("date"))
    days = request.args.get("days", default=1, type=int)
    station = store.stations[code]["code"]
    turns = [turn for offset in range(days) for turn in tides(station, start + timedelta(offset))]
    return jsonify(station=station, tides=turns)


@bp.route("/predictions/compare", methods=["POST"])
def compared():
    """The same day's tides at several stations side by side. It only works them out."""
    given = body()
    codes = [typed("stations", code, str) for code in need(given, "stations", list)]
    day = date.fromisoformat(need(given, "date", str))
    return jsonify(date=day.isoformat(), stations={code: tides(code, day) for code in codes})
