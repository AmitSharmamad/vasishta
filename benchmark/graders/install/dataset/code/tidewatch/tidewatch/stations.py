"""The gauges: where each one stands and what it measures against."""

from flask import Blueprint, jsonify, request

from tidewatch import store
from tidewatch.fields import body, maybe, need, one_of

bp = Blueprint("stations", __name__)
#: What a height is measured from.
DATUMS = ("MLLW", "MSL", "LAT")


@bp.route("/stations", methods=["GET"])
def listed():
    """The stations, by code; narrowed to one region when the query names it."""
    region = request.args.get("region", default="", type=str)
    limit = request.args.get("limit", default=100, type=int)
    rows = [s for s in store.stations.values() if not region or s["region"] == region]
    return jsonify(stations=sorted(rows, key=lambda s: s["code"])[:limit])


@bp.route("/stations", methods=["POST"])
def added():
    """Put a new gauge on the map."""
    given = body()
    station = {
        "code": need(given, "code", str),
        "name": need(given, "name", str),
        "latitude": need(given, "latitude", float),
        "longitude": need(given, "longitude", float),
        "region": maybe(given, "region", str, ""),
        "datum": one_of(given, "datum", DATUMS, "MSL"),
        "active": True,
    }
    store.stations[station["code"]] = station
    return jsonify(station), 201


@bp.route("/stations/<code>", methods=["GET"])
def one(code: str):
    return jsonify(store.stations[code])


@bp.route("/stations/<code>", methods=["PUT"])
def changed(code: str):
    """Rename a station, move it to another region, or switch it off."""
    station, given = store.stations[code], body()
    station["name"] = maybe(given, "name", str, station["name"])
    station["region"] = maybe(given, "region", str, station["region"])
    station["active"] = maybe(given, "active", bool, station["active"])
    return jsonify(station)


@bp.route("/stations/<code>", methods=["DELETE"])
def removed(code: str):
    """Take a station off the map, with every reading it made."""
    del store.stations[code]
    for key in [key for key, reading in store.readings.items() if reading["station"] == code]:
        del store.readings[key]
    return "", 204
