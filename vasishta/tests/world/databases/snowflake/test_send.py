"""One statement on the stand-in: read across partitions, polled while running, cut, cancelled."""

import json

import pytest

from tests.world.databases.snowflake.server import HANDLE, JSON, STATEMENTS, Vendor, run
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.snowflake.send import Failure, Row

COLUMNS = ["ID", "TITLE"]
THREE: list[list[Row]] = [[["1", "a"]], [["2", "b"]], [["3", None]]]
#: What one row of two one-character values takes against the cap.
ROW = 7 + 2 * (4 + 1)


async def test_rows_are_read_across_every_partition_with_the_token_on_each_request() -> None:
    vendor = Vendor(COLUMNS, THREE)
    sent = await run(vendor)
    assert (sent.columns, sent.rows) == (COLUMNS, [["1", "a"], ["2", "b"], ["3", None]])
    assert (sent.rowcount, sent.ended, sent.error) == (3, "closed", None)
    asked = [(method, path, query) for method, path, query, _, _ in vendor.seen]
    further = f"{STATEMENTS}/{HANDLE}"
    assert asked == [
        ("POST", STATEMENTS, "async=true"),
        ("GET", further, ""),
        ("GET", further, "partition=1"),
        ("GET", further, "partition=2"),
    ]
    assert all(headers["authorization"] == "Bearer a-token" for _, _, _, headers, _ in vendor.seen)


async def test_rows_past_the_cap_are_left_and_no_further_partition_is_asked_for() -> None:
    vendor = Vendor(COLUMNS, THREE)
    sent = await run(vendor, cap=ROW)
    assert (sent.rows, sent.rowcount, sent.ended) == ([["1", "a"]], 3, "cap")
    assert [query for _, _, query, _, _ in vendor.seen] == ["async=true", ""]


async def test_a_statement_still_running_is_asked_about_until_it_is_done() -> None:
    vendor = Vendor(COLUMNS, [[["1", "a"]]], running=2)
    sent = await run(vendor)
    assert (sent.rows, sent.ended) == ([["1", "a"]], "closed")
    assert [method for method, *_ in vendor.seen] == ["POST", "GET", "GET", "GET"]


async def test_at_the_deadline_the_statement_is_cancelled_and_the_call_refuses() -> None:
    vendor = Vendor(COLUMNS, [], stuck=True)
    with pytest.raises(Refused) as refused:
        await run(vendor, timeouts=Timeouts(total_s=0.3))
    assert refused.value.refusal is Refusal.UNREACHABLE
    assert "may or may not have been carried out" in str(refused.value)
    assert vendor.seen[-1][:2] == ("POST", f"{STATEMENTS}/{HANDLE}/cancel")


async def test_a_failed_statement_comes_back_in_snowflakes_own_words() -> None:
    said = {"code": "002003", "sqlState": "42S02", "message": "Object 'NONE' does not exist."}
    vendor = Vendor(COLUMNS, [], fault=(422, JSON, json.dumps(said).encode()))
    sent = await run(vendor, "SELECT * FROM none")
    assert sent.error == Failure(code="002003", sql_state="42S02", message=said["message"])
    assert (sent.columns, sent.rows, sent.ended) == (None, [], "closed")


async def test_a_refused_token_refuses_and_a_body_not_the_apis_says_so() -> None:
    refusing = Vendor(COLUMNS, [], fault=(401, JSON, b'{"code": "390303"}'))
    with pytest.raises(Refused) as refused:
        await run(refusing)
    assert refused.value.refusal is Refusal.CREDENTIAL_REJECTED
    broken = Vendor(COLUMNS, [], fault=(502, b"text/html", b"<html>bad gateway</html>"))
    with pytest.raises(Refused) as refused:
        await run(broken)
    assert refused.value.refusal is Refusal.UNREACHABLE
    assert "502" in str(refused.value)


async def test_a_fault_while_reading_keeps_the_rows_so_far_and_cancels_the_statement() -> None:
    vendor = Vendor(COLUMNS, THREE, fault=(503, b"text/html", b"<html>unavailable</html>"), at=2)
    sent = await run(vendor)
    assert (sent.rows, sent.ended) == ([["1", "a"]], "dropped")
    assert vendor.seen[-1][:2] == ("POST", f"{STATEMENTS}/{HANDLE}/cancel")


async def test_a_throttled_poll_comes_back_as_snowflakes_own_answer() -> None:
    said = b'{"code": "000610", "message": "too many requests"}'
    sent = await run(Vendor(COLUMNS, THREE, fault=(429, JSON, said), at=1))
    assert sent.error is not None
    assert (sent.error.code, sent.error.message) == ("000610", "too many requests")


async def test_a_result_without_its_handle_reads_its_partitions_by_the_first_handle() -> None:
    sent = await run(Vendor(COLUMNS, THREE, bare=True))
    assert sent.rows == [["1", "a"], ["2", "b"], ["3", None]]
