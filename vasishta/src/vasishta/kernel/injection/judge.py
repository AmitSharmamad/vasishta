"""One pinned decision over a situation and candidate memories: how much each should steer."""

from collections.abc import Mapping
from typing import Literal

from langchain_core.decisions import Noul, NoulAnswer, Question
from pydantic import BaseModel, JsonValue

from vasishta.config import Judge
from vasishta.kernel.judge import judge
from vasishta.kernel.memory.memory import Memory
from vasishta.pointers import short

#: How much of a result the key and the judge read: its opening, where it says what happened.
CUT = 2_000
#: Below this a memory is held back; the judge gives the number, the code keeps the line.
STEERS = 0.5
Word = Literal["steers", "held", "unjudged"]
NEEDED = "Memory {id} rings a bell, given what just happened."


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


def candidate(memory: Memory) -> dict[str, JsonValue]:
    """A candidate as the judge sees it: its id, its kind and its body."""
    return {"id": short(memory.id), "kind": memory.kind, "body": memory.body}


def read(answers: Mapping[str, object], candidates: list[Memory]) -> dict[str, Judgment]:
    """One judgment per candidate by its id; a missing or odd answer leaves that one unjudged."""
    out: dict[str, Judgment] = {}
    for memory in candidates:
        answer = answers.get(short(memory.id))
        out[short(memory.id)] = (
            Judgment(strength=answer.noul) if isinstance(answer, NoulAnswer) else UNJUDGED
        )
    return out


async def judged(
    pinned: Judge | None, situation: Situation, candidates: list[Memory]
) -> dict[str, Judgment]:
    """One call, one question per candidate; no judge, no key or no answer leaves all unjudged."""
    if not candidates:
        return {}
    state: dict[str, JsonValue] = {
        "task": situation.task,
        "observed": [{"text": text, "reason": reason} for text, reason in situation.observed],
        "present": [{"id": name, "body": body} for name, body in situation.present],
        "candidates": [candidate(m) for m in candidates],
    }
    questions: dict[str, Question] = {
        short(m.id): Noul(instructions=NEEDED.format(id=short(m.id))) for m in candidates
    }
    return read(await judge.judged(pinned, state, questions), candidates)
