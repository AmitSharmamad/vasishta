"""The injection judge: one call, one question per candidate, read by id; none is unjudged."""

from pydantic import HttpUrl, SecretStr
from typesafe_sdk import NoulAnswer

from tests.conftest import Connection
from tests.world.fakes import vector
from vasishta.agent.http.users import USER
from vasishta.config import Judge
from vasishta.kernel.injection.judge import UNJUDGED, Situation, judged, read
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
    keyless = Judge(model="jev-1.13.0", url=HttpUrl("http://127.0.0.1:9"))
    assert await judged(keyless, SITUATION, [one]) == {short(one.id): UNJUDGED}
    silent = keyless.model_copy(update={"key": SecretStr("k"), "timeout_s": 0.5})
    assert await judged(silent, SITUATION, [one]) == {short(one.id): UNJUDGED}
