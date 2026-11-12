"""The replay's pure parts, by hand; that it agrees with the server is checked at run time."""

from datetime import UTC, datetime, timedelta

import pytest

from lab.embed import Cached
from lab.alike import pairs, queries, table
from lab.replay import by_fact, by_tier, carries, habits, lifted_sql, measured, mistakes, rank_of, real_uses, score_of
from vasishta.host import Host
from vasishta.kernel.memory.memory import HALF_LIFE_DAYS, PRIOR

NOW = datetime(2026, 11, 6, tzinfo=UTC)


def row(message: str, *, shown: bool = True, used: bool = False, held: bool | None = None, days: float = 0) -> dict:
    return {"message_id": message, "memory": "m", "shown": shown, "used": used, "held_up": held, "at": NOW - timedelta(days=days)}


def test_the_score_is_the_servers_formula() -> None:
    assert (PRIOR, HALF_LIFE_DAYS) == (3, 30)
    assert score_of(0.5, [], NOW) == 0.5
    # shown twice, never named: (0+3)/(2+3)
    assert score_of(1.0, [row("a"), row("b")], NOW) == pytest.approx(3 / 5)
    # shown once, named and held up: (1+3)/(1+3) * (1+3)/(1+3)
    assert score_of(1.0, [row("a", used=True, held=True)], NOW) == pytest.approx(1.0)
    # named and failed: (1+3)/(1+3) * 3/(1+3)
    assert score_of(1.0, [row("a", used=True, held=False)], NOW) == pytest.approx(3 / 4)
    # named with no outcome, not shown: (1+3)/3 and nothing else: the rise a refused call leaves
    assert score_of(1.0, [row("a", shown=False, used=True)], NOW) == pytest.approx(4 / 3)
    # a showing thirty days old counts half
    assert score_of(1.0, [row("a", days=30)], NOW) == pytest.approx(3 / 3.5)


def test_with_real_uses_a_naming_on_a_call_that_does_not_carry_it_is_only_a_showing() -> None:
    rows = [row("a", used=True, held=True), row("b", used=True, held=True)]
    assert score_of(1.0, rows, NOW) == pytest.approx(1.0)
    only_a = score_of(1.0, rows, NOW, {("a", "m")})
    assert only_a == pytest.approx((1 + 3) / (2 + 3) * (1 + 3) / (1 + 3))
    assert score_of(1.0, rows, NOW, set()) == pytest.approx(3 / 5)


def test_a_call_carries_a_value_in_its_own_fields_not_in_its_reason() -> None:
    assert carries({"reason": "x", "body": {"channel": "C02ENG"}}, ["C02ENG"])
    assert carries({"body": {"channel": "c02eng", "text": "a"}}, ["C02ENG"])
    assert not carries({"reason": "C02ENG", "citations": ["C02ENG"], "query": "q"}, ["C02ENG"])
    assert not carries({"body": {"a": "C02ENG"}}, ["C02ENG", "other"])
    assert not carries({"body": {"a": "b"}}, [])


def test_the_real_uses_of_a_chat_are_the_namings_on_calls_that_carry_the_value() -> None:
    named = {"kind": "memory", "memory": "m"}
    record = {
        "calls": [
            {"reply": "r1", "args": {"query": "how to post"}, "cited": [named]},
            {"reply": "r2", "args": {"body": {"channel": "C02ENG"}}, "cited": [named, {"kind": "document"}, {"kind": "memory"}]},
        ]
    }
    assert real_uses(record, {"m": ["C02ENG"]}) == {("r2", "m")}
    assert real_uses(record, {"m": []}) == set()


class Hit:
    def __init__(self, service: str, key: str) -> None:
        self.service, self.key = service, key


def test_ranks_and_what_is_measured_of_them() -> None:
    hits = [Hit("a", "1"), Hit("b", "2"), Hit("c", "3")]
    assert rank_of(hits, {("b", "2"), ("c", "3")}) == 2
    assert rank_of(hits, {("z", "9")}) is None
    got = measured([1, 2, None, 10])
    assert got == {"n": 4, "mrr": pytest.approx((1 + 0.5 + 0.1) / 4), "first": 0.25, "page": 0.5}
    assert measured([])["mrr"] is None


def test_the_tier_table_reads_only_the_first_search_of_each_chat() -> None:
    base = {"arm": "a", "variant": "log", "tier": "frequent", "occurrence": 0}
    rows = [{**base, "first": True, "rank_none": 2, "rank_log": 1}, {**base, "first": False, "rank_none": 9, "rank_log": 9}]
    assert by_tier(rows) == [["a", "log", "frequent", 1, "0.50", "1.00", "0.00", "1.00", "1.00", "1.00"]]


def test_a_mistake_is_the_stale_value_reaching_the_world() -> None:
    base = {"arm": "a", "variant": "log", "seed": 0, "fact": "f", "occurrence": 0, "done": False, "stale": "billing-core"}
    wrong = {**base, "world": [{"path": "/github/repos/amit-dev/billing-core/issues"}], "calls": [{"tool": "revise"}]}
    right = {**base, "occurrence": 1, "done": True, "world": [{"path": "/github/repos/amit-dev/payments/issues"}], "calls": []}
    assert by_fact(mistakes([wrong, right])) == [["a", "log", 1, 1, 1, 1, 0], ["a", "log", 2, 1, 0, 0, 1]]


def test_an_ambiguous_ask_counts_by_the_way_the_person_was_reached() -> None:
    def ask(habit: str, path: str) -> dict:
        return {"arm": "a", "phase": "ambiguous", "habit": habit, "world": [{"path": path}]}

    records = [ask("slack", "/slack/chat.postMessage"), ask("slack", "/mail/messages/send"), ask("mail", "/mail/messages/send"), {"arm": "a", "phase": "explicit", "habit": "mail", "world": []}]
    assert habits(records) == [["a", "mail", 1, 0, 1, 1], ["a", "slack", 2, 1, 1, 1]]


async def test_a_text_is_embedded_once(monkeypatch, tmp_path) -> None:
    import lab.embed as embed

    asked: list[list[str]] = []

    async def fake(self: object, texts: list[str]) -> list[list[float]]:
        asked.append(texts)
        return [[float(len(t))] for t in texts]

    monkeypatch.setattr(Host, "embed", fake)
    monkeypatch.setattr(embed, "CACHE", tmp_path)

    class Config:
        class embedder:  # noqa: N801
            model = "m"

    host = Cached(config=Config, pool=None, http=None, encryption=None, run=None, now=None, scheduler=None)
    assert await host.embed(["aa", "b", "aa"]) == [[2.0], [1.0], [2.0]]
    assert await host.embed(["b", "ccc"]) == [[1.0], [3.0]]
    assert asked == [["aa", "b"], ["ccc"]]
    assert embed.loaded("m") == {"aa": [2.0], "b": [1.0], "ccc": [3.0]}


def test_the_replay_asks_the_servers_own_lift_with_only_a_moment_added() -> None:
    from vasishta.kernel.citation.log import LIFTED

    assert "k.at < %(before)s" in lifted_sql()
    assert lifted_sql().replace("k.at < %(before)s AND ", "") == LIFTED


def test_two_queries_are_alike_by_cosine_and_labelled_by_the_operations_they_needed() -> None:
    search = lambda text: {"tool": "search", "outcome": "answered", "args": {"query": text}}  # noqa: E731
    records = [
        {"gold_operations": [["slack", "POST /x"]], "calls": [search("post a note"), search("later one")]},
        {"gold_operations": [["slack", "POST /x"]], "calls": [search("slack write a note")]},
        {"gold_operations": [["mail", "GET /y"]], "calls": [search("read mail")]},
    ]
    labels = queries(records)
    assert labels == {"post a note": {("slack", "POST /x")}, "write a note": {("slack", "POST /x")}, "read": {("mail", "GET /y")}}
    vectors = {"post a note": [1.0, 0.0], "write a note": [0.9, 0.1], "read": [0.0, 1.0]}
    found = pairs(labels, vectors)
    assert sorted(one for _, one in found) == [False, False, True]
    row = next(r for r in table(found) if r["threshold"] == 0.9)
    assert (row["caught"], row["precise"], row["pairs"]) == (1.0, 1.0, 1)
