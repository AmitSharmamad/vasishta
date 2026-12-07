"""The water heights a gauge measured."""

from flask import Blueprint, jsonify, request

from tidewatch import store
from tidewatch.fields import Wrong, asked, body, need, one_of

bp = Blueprint("readings", __name__)
#: How far a reading is to be trusted.
QUALITIES = ("good", "suspect", "bad")


@bp.route("/stations/<code>/readings", methods=["GET"])
def listed(code: str):
    """A station's readings between two moments, thinned to one every so many minutes."""
    start, end = asked("start"), asked("end")
    interval = request.args.get("interval", default=0, type=int)
    rows = [
        reading
        for reading in store.readings.values()
        if reading["station"] == store.stations[code]["code"] and start <= reading["at"] <= end
    ]
    rows.sort(key=lambda reading: reading["at"])
    return jsonify(readings=rows[:: max(interval // 6, 1)])


@bp.route("/stations/<code>/readings", methods=["POST"])
def recorded(code: str):
    """Record a batch of heights a gauge measured."""
    station = store.stations[code]
    batch = need(body(), "readings", list)
    made = []
    for item in batch:
        if not isinstance(item, dict):
            raise Wrong("each reading must be an object")
        reading = {
            "id": next(store.ids),
            "station": station["code"],
            "at": need(item, "at", str),
            "height_m": need(item, "height_m", float),
            "quality": one_of(item, "quality", QUALITIES, "good"),
        }
        store.readings[reading["id"]] = reading
        made.append(reading)
    return jsonify(readings=made), 201


@bp.route("/stations/<code>/readings/latest", methods=["GET"])
def latest(code: str):
    rows = [r for r in store.readings.values() if r["station"] == store.stations[code]["code"]]
    return jsonify(max(rows, key=lambda reading: reading["at"]) if rows else None)


@bp.route("/readings/<int:reading_id>", methods=["DELETE"])
def struck(reading_id: int):
    """Strike one reading from the record."""
    del store.readings[reading_id]
    return "", 204
