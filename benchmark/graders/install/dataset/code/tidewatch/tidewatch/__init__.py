"""Tidewatch: tide gauges along a coast."""

from flask import Flask, jsonify

from tidewatch import alerts, auth, predictions, readings, stations
from tidewatch.fields import Wrong

#: The address the service is deployed at.
PUBLIC_URL = "https://tidewatch.example"
#: Every route of every part hangs under this.
PREFIX = "/api"


def create_app() -> Flask:
    app = Flask(__name__)
    app.before_request(auth.signed_in)
    for part in (stations, readings, predictions, alerts):
        app.register_blueprint(part.bp, url_prefix=PREFIX)

    @app.errorhandler(Wrong)
    def wrong(error: Wrong):
        return jsonify(error=str(error)), 400

    @app.errorhandler(KeyError)
    def missing(error: KeyError):
        return jsonify(error=f"nothing by the name {error.args[0]}"), 404

    return app
