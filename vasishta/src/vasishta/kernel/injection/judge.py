"""One pinned decision over a situation and candidate memories: how much each should steer."""

from typing import Literal

from pydantic import BaseModel
from typesafe_sdk import AsyncTypeSafeClient, JSONValue, Noul, NoulAnswer, Question, TypeSafeError

from vasishta.config import Judge
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import short

#: How much of a result the key and the judge read: its opening, where it says what happened.
CUT = 2_000
#: Below this a memory is held back; the judge gives the number, the code keeps the line.
STEERS = 0.5
Word = Literal["steers", "held", "unjudged"]
NEEDED = (
    "Memory {id} is needed for the next step toward the task, in what to do or in how to "
    "answer, given what just happened."
)


class Situation(BaseModel):
    """What the judge reads: the task, what just happened, and what the model already sees."""

    model_config = {"frozen": True}

    task: str
    #: Each observation since the model last spoke: its text cut short, and the reason if a result.
    observed: list[tuple[str, str]]
    #: Memories already in front of the model: id and body.
    present: list[tuple[str, str]]


class Judgment(BaseModel):
    model_config = {"frozen": True}

    #: How much the memory should shape the next step, 0 to 1; none when no judge answered.
    strength: float | None


UNJUDGED = Judgment(strength=None)


def candidate(memory: Memory) -> dict[str, JSONValue | None]:
    """A candidate as the judge sees it: the body and its standing from the log."""
    last_used = None if memory.last_used_at is None else memory.last_used_at.isoformat()
    return {
        "id": short(memory.id),
        "kind": memory.kind,
        "body": memory.body,
        "shown": memory.shown,
        "named": memory.used,
        "last_used": last_used,
        "revised": memory.updated_at.isoformat(),
    }


def read(answers: dict[str, object], candidates: list[Memory]) -> dict[str, Judgment]:
    """One judgment per candidate by its id; a missing or odd answer leaves that one unjudged."""
    out: dict[str, Judgment] = {}
    for memory in candidates:
        answer = answers.get(short(memory.id))
        out[short(memory.id)] = (
            Judgment(strength=answer.noul) if isinstance(answer, NoulAnswer) else UNJUDGED
        )
    return out


async def judged(
    judge: Judge | None, situation: Situation, candidates: list[Memory]
) -> dict[str, Judgment]:
    """One call, one question per candidate; no judge, no key or no answer leaves all unjudged."""
    unjudged = {short(m.id): UNJUDGED for m in candidates}
    if not candidates or judge is None or judge.key is None:
        return unjudged
    state: dict[str, JSONValue] = {
        "task": situation.task,
        "observed": [{"text": text, "reason": reason} for text, reason in situation.observed],
        "present": [{"id": name, "body": body} for name, body in situation.present],
        "candidates": [candidate(m) for m in candidates],
    }
    questions: dict[str, Question] = {
        short(m.id): Noul(instructions=NEEDED.format(id=short(m.id))) for m in candidates
    }
    client = AsyncTypeSafeClient(
        api_key=judge.key.get_secret_value(),
        model=judge.model,
        base_url=str(judge.url),
        timeout=judge.timeout_s,
    )
    try:
        async with client:
            answered = await client.system_one(state, questions)
    except TypeSafeError:
        answered = None
    return unjudged if answered is None else read(dict(answered.answers), candidates)
