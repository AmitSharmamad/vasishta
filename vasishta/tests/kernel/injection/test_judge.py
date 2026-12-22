"""The injection judge: one call, one question per candidate, read by id; none is unjudged."""

from langchain_core.decisions import NoulAnswer
from pydantic import HttpUrl, JsonValue, SecretStr

from tests.conftest import Connection
from tests.kernel.judge.server import Vendor, serving
from tests.world.fakes import USER, vector
from vasishta.config import Judge
from vasishta.kernel.injection.judge import (
    NEEDED,
    UNJUDGED,
    Judgment,
    Situation,
    judged,
    read,
)
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import short

SITUATION = Situation(task="refund order 4417", observed=[("the charge is ch_3P9", "")], present=[])


async def test_answers_read_back_by_id_and_an_odd_one_leaves_that_memory_unjudged(
    connection: Connection,
) -> None:
    one = await Memory.write(connection, USER, "fact", "one", vector("one"))
    two = await Memory.write(connection, USER, "fact", "two", vector("two"))
    three = await Memory.write(connection, USER, "fact", "three", vector("three"))
    answers = {short(one.id): NoulAnswer(type="noul", noul=0.83), short(two.id): "yes"}
    verdicts = read(answers, [one, two, three])
    assert verdicts[short(one.id)].strength == 0.83
    assert verdicts[short(two.id)] == UNJUDGED
    assert verdicts[short(three.id)] == UNJUDGED


async def test_no_judge_no_key_or_no_answer_leaves_every_candidate_unjudged(
    connection: Connection,
) -> None:
    one = await Memory.write(connection, USER, "fact", "one", vector("one"))
    assert await judged(None, SITUATION, []) == {}
    assert await judged(None, SITUATION, [one]) == {short(one.id): UNJUDGED}
    keyless = Judge(model="jev:jev-1.13.0", url=HttpUrl("http://127.0.0.1:9"))
    assert await judged(keyless, SITUATION, [one]) == {short(one.id): UNJUDGED}
    silent = keyless.model_copy(update={"key": SecretStr("k"), "timeout_s": 0.5})
    assert await judged(silent, SITUATION, [one]) == {short(one.id): UNJUDGED}


async def test_a_judge_that_answers_gives_each_memory_asked_about_its_strength(
    connection: Connection,
) -> None:
    one = await Memory.write(connection, USER, "fact", "one", vector("one"))
    two = await Memory.write(connection, USER, "fact", "two", vector("two"))
    answers: dict[str, JsonValue] = {short(one.id): {"type": "noul", "noul": 0.83}}
    vendor = Vendor(200, {"model": "jev-1.13.0", "answers": answers})
    async with serving(vendor) as port:
        url = HttpUrl(f"http://127.0.0.1:{port}")
        answering = Judge(model="jev:jev-1.13.0", url=url, key=SecretStr("k"))
        verdicts = await judged(answering, SITUATION, [one, two])
    assert verdicts == {short(one.id): Judgment(strength=0.83), short(two.id): UNJUDGED}
    [asked] = vendor.seen
    assert isinstance(asked.body, dict)
    assert asked.body["questions"] == {
        short(memory.id): {"type": "noul", "instructions": NEEDED.format(id=short(memory.id))}
        for memory in (one, two)
    }
