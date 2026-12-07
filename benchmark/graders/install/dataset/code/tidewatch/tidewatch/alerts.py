"""A word to someone when the water at a station rises past a height."""

from flask import Blueprint, jsonify, request

from tidewatch import store
from tidewatch.fields import body, need

bp = Blueprint("alerts", __name__)


@bp.route("/alerts", methods=["GET", "POST"])
def alerts():
    """GET lists the alerts that are set. POST sets one: from then on its address gets mail."""
    if request.method == "GET":
        return jsonify(alerts=list(store.alerts.values()))
    given = body()
    alert = {
        "id": next(store.ids),
        "station": store.stations[need(given, "station", str)]["code"],
        "above_m": need(given, "above_m", float),
        "notify": need(given, "notify", str),
    }
    store.alerts[alert["id"]] = alert
    return jsonify(alert), 201


@bp.route("/alerts/<int:alert_id>", methods=["DELETE"])
def cleared(alert_id: int):
    """Stop an alert."""
    del store.alerts[alert_id]
    return "", 204
