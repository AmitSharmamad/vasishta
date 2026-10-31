"""Signatures match the reference values AWS publishes, computed by botocore at a frozen time."""

from datetime import UTC, datetime

import pytest
from pydantic import SecretStr

from vasishta.world.core.refusals import Refused
from vasishta.world.security.api.calling import Request
from vasishta.world.security.api.signed import Signed

NOW = datetime(2015, 8, 30, 12, 36, tzinfo=UTC)
SECRET = SecretStr("AKIDEXAMPLE:wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY")
URL = "https://iam.amazonaws.com/?Action=ListUsers&Version=2010-05-08"
HEADERS = {"Content-Type": "application/x-www-form-urlencoded; charset=utf-8"}
SCOPE = "AKIDEXAMPLE/20150830/us-east-1/iam/aws4_request"
SIGNED = "content-type;host;x-amz-date"


def scheme() -> Signed:
    return Signed(allowed_hosts=[], algorithm="aws_sigv4", region="us-east-1", service="iam")


def test_the_documented_get_request() -> None:
    attachment = scheme().attach(SECRET, Request(method="GET", url=URL, headers=HEADERS), NOW)
    assert attachment.headers["X-Amz-Date"] == "20150830T123600Z"
    assert attachment.headers["Authorization"] == (
        f"AWS4-HMAC-SHA256 Credential={SCOPE}, SignedHeaders={SIGNED},"
        " Signature=5d672d79c15b13162d9279b0855cfba6789a8edb4c82c400e06b5924a6f2b5d7"
    )


def test_a_post_with_a_body() -> None:
    request = Request(method="POST", url=URL, headers=HEADERS, body=b'{"a":1}')
    attachment = scheme().attach(SECRET, request, NOW)
    assert attachment.headers["Authorization"].endswith(
        "Signature=61eb7e85396acf2089d0ad421a143cf3b473e0e0ba16f097ec49a4858dd452ed"
    )


def test_a_secret_without_a_colon_is_refused() -> None:
    with pytest.raises(Refused):
        scheme().attach(SecretStr("AKIDEXAMPLE"), Request(method="GET", url=URL), NOW)
