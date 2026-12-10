"""One statement on a local BigQuery: pages, a job asked after, a fault, a cap and a deadline."""

import json

import httpx
import pytest

from tests.world.databases.bigquery.server import ACCESS, Vendor, failed, row, run
from vasishta.world.core.refusals import Refusal, Refused
from vasishta.world.core.timeouts import Timeouts
from vasishta.world.databases.bigquery.call import Param

SHORT = Timeouts(connect_s=1, total_s=0.3)


async def test_the_query_carries_the_token_and_its_rows_come_back_with_their_count() -> None:
    vendor = Vendor(pages=[[row("pen", "2"), row("ink", "5")]])
    sent = await run(vendor, params=[Param(name="id", type="INT64", value=7)])
    assert [one.name for one in sent.columns or []] == ["name", "count"]
    assert (sent.rows, sent.rowcount, sent.ended) == (
        [row("pen", "2"), row("ink", "5")],
        2,
        "closed",
    )
    (asked,) = vendor.seen
    assert asked.headers["authorization"] == f"Bearer {ACCESS}"
    assert json.loads(asked.body)["queryParameters"][0]["name"] == "id"


async def test_an_unfinished_job_is_asked_after_where_it_runs_until_it_is_done() -> None:
    vendor = Vendor(pages=[[row("pen", "2")]], unfinished=2)
    sent = await run(vendor)
    assert (sent.rows, sent.ended) == ([row("pen", "2")], "closed")
    posted, *polls = vendor.seen
    assert posted.method == "POST"
    assert [(one.method, one.path) for one in polls] == [
        ("GET", "/bigquery/v2/projects/shop-1/queries/job_1")
    ] * 2
    assert all(one.query["location"] == "EU" for one in polls)
    assert json.loads(posted.body)["formatOptions"] == {"useInt64Timestamp": True}
    assert all(one.query["formatOptions.useInt64Timestamp"] == "true" for one in polls)


async def test_every_page_is_read_in_turn_by_its_token() -> None:
    vendor = Vendor(pages=[[row("a", "1")], [row("b", "2")], [row("c", "3")]])
    sent = await run(vendor)
    assert (sent.rows, sent.rowcount, sent.ended) == (
        [row("a", "1"), row("b", "2"), row("c", "3")],
        3,
        "closed",
    )
    assert [one.query.get("pageToken") for one in vendor.seen] == [None, "1", "2"]


async def test_rows_past_the_cap_are_left_and_no_further_page_is_asked() -> None:
    pages = [[row("a", "1"), row("b", "2")], [row("c", "3")], [row("d", "4")]]
    vendor = Vendor(pages=pages)
    sent = await run(vendor, cap=10)
    assert (sent.rows, sent.ended) == ([row("a", "1")], "cap")
    assert len(vendor.seen) == 1


async def test_a_change_answers_its_count_and_no_table() -> None:
    sent = await run(Vendor(changed="4"), "UPDATE shop.orders SET paid = true WHERE true")
    assert (sent.columns, sent.rows, sent.rowcount) == (None, [], 4)


async def test_bigquerys_own_fault_is_the_answer() -> None:
    vendor = Vendor(failure=failed(404, "notFound", "Not found: Table shop-1:shop.nothing"))
    sent = await run(vendor)
    assert sent.error is not None
    assert (sent.error.reason, sent.error.location) == ("notFound", "q")
    assert sent.error.message == "Not found: Table shop-1:shop.nothing"
    assert sent.columns is None


async def test_an_answer_that_is_not_googles_says_its_status() -> None:
    sent = await run(Vendor(failure=(502, b"<html>bad gateway</html>")))
    assert sent.error is not None
    assert (sent.error.reason, sent.error.message) == ("502", "Bad Gateway")


async def test_at_the_deadline_the_job_is_asked_to_stop_and_the_rows_before_are_kept() -> None:
    slow = Vendor(pages=[[row("a", "1")], [row("b", "2")]], slow_s=0.2)
    sent = await run(slow, timeouts=SHORT)
    assert (sent.rows, sent.ended) == ([row("a", "1")], "deadline")
    assert slow.cancelled == ["/bigquery/v2/projects/shop-1/jobs/job_1/cancel"]
    assert slow.seen[-1].query["location"] == "EU"


async def test_a_job_with_no_rows_at_the_deadline_is_stopped_and_refuses_as_unsure() -> None:
    vendor = Vendor(pages=[[row("a", "1")]], unfinished=100, slow_s=0.1)
    with pytest.raises(Refused) as caught:
        await run(vendor, timeouts=SHORT)
    assert caught.value.refusal is Refusal.UNREACHABLE
    assert "may or may not" in str(caught.value)
    assert vendor.cancelled == ["/bigquery/v2/projects/shop-1/jobs/job_1/cancel"]


async def test_a_long_job_is_known_from_its_first_answer_and_stopped_at_the_deadline() -> None:
    vendor = Vendor(pages=[[row("a", "1")]], unfinished=100, holding=True)
    with pytest.raises(Refused) as caught:
        await run(vendor, timeouts=Timeouts(connect_s=1, read_s=0.2, total_s=2))
    assert caught.value.refusal is Refusal.UNREACHABLE
    assert json.loads(vendor.seen[0].body)["timeoutMs"] == 1000
    assert vendor.cancelled == ["/bigquery/v2/projects/shop-1/jobs/job_1/cancel"]


async def test_a_refused_token_asks_the_user_to_sign_in_again() -> None:
    vendor = Vendor(failure=failed(401, "authError", "Invalid Credentials"))
    with pytest.raises(Refused) as caught:
        await run(vendor)
    assert caught.value.refusal is Refusal.CREDENTIAL_REJECTED


@pytest.mark.parametrize("error", [httpx.ReadError("lost"), httpx.DecodingError("garbled")])
async def test_an_answer_lost_after_the_job_is_known_stops_the_job(error: httpx.HTTPError) -> None:
    vendor = Vendor(pages=[[row("a", "1")]], unfinished=1, breaks=error)
    with pytest.raises(Refused) as caught:
        await run(vendor)
    assert caught.value.refusal is Refusal.UNREACHABLE
    assert vendor.cancelled == ["/bigquery/v2/projects/shop-1/jobs/job_1/cancel"]


async def test_a_wait_of_nothing_does_not_ask_again_at_once() -> None:
    vendor = Vendor(pages=[[row("a", "1")]], unfinished=1000)
    with pytest.raises(Refused):
        await run(vendor, timeouts=Timeouts(connect_s=1, read_s=0, total_s=1))
    assert len(vendor.seen) <= 4
