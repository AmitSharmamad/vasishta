"""A web call is a REST call without the service, or a pin that names one and nothing else."""

import pytest
from pydantic import ValidationError

from vasishta.world.web.call import WebCall


def test_a_call_becomes_a_rest_call_to_the_engine() -> None:
    call = WebCall(method="GET", endpoint="/v1/search", query_params={"query": "stripe"})
    through = call.through("tinyfish")
    assert through.service == "tinyfish"
    assert through.method == "GET"
    assert through.endpoint == "/v1/search"
    assert through.query_params == {"query": "stripe"}
    assert "pin" not in through.model_dump()


def test_a_pin_names_the_service_and_nothing_else() -> None:
    assert WebCall(pin=True, service="tinyfish").service == "tinyfish"
    with pytest.raises(ValidationError):
        WebCall(pin=True)
    with pytest.raises(ValidationError):
        WebCall(pin=True, service="tinyfish", method="GET", endpoint="/v1/search")


def test_a_call_has_a_method_and_an_endpoint_and_no_service() -> None:
    with pytest.raises(ValidationError):
        WebCall(method="GET")
    with pytest.raises(ValidationError):
        WebCall(endpoint="/v1/search")
    with pytest.raises(ValidationError):
        WebCall(method="GET", endpoint="/v1/search", service="tinyfish")
