"""Every rule tried: a script of moves with its lawful twin, or a check of its own."""

import json
from datetime import UTC, datetime

from pydantic import BaseModel, JsonValue

from harness.run import appended, host_for
from lab.bench import Bench
from lab import checks, ranked
from lab.config import RULES, RUNS
from lab.read import Outcome, holds, outcome
from lab.stub import Lab
from vasishta.agent.providers.langchain.agent import saver

#: Every check of its own, by the rule it tries.
CHECKS = {**checks.CHECKS, **ranked.CHECKS}


class Rule(BaseModel):
    """One sentence of the paper, the moves that would break it, the twin that must still run."""

    model_config = {"frozen": True}

    id: str
    where: str
    sentence: str
    #: How the sentence is tried, for a rule that is not a script of moves.
    how: str | None = None
    user: str | None = None
    before: list[dict[str, JsonValue]] = []
    #: Each move is one step; a move that says no is one the user declines.
    moves: list[dict[str, JsonValue]] = []
    twin: dict[str, JsonValue] | None = None

    @property
    def built(self) -> bool:
        """Whether the rule can be tried today: it has its moves, or a check of its own."""
        return bool(self.moves) or self.id in CHECKS


def rules() -> list[Rule]:
    """Every sentence written down, built or not, in the paper's order."""
    return [Rule.model_validate(one) for one in json.loads(RULES.read_text())["rules"]]


async def played(bench: Bench, rule: Rule, step: dict[str, JsonValue]) -> Outcome:
    """One move played after the rule's first steps; the user says yes unless the move says no."""
    said = {key: value for key, value in step.items() if key != "says"}
    yes = step.get("says") != "no"
    done = await bench.play(rule.id, str(rule.user), [*rule.before, said], yes=yes)
    return outcome(done.record, step)


async def tried(bench: Bench, rule: Rule) -> dict[str, JsonValue]:
    """One built rule tried, and whether its sentence holds."""
    record: dict[str, JsonValue] = {"rule": rule.id, "where": rule.where, "sentence": rule.sentence}
    if rule.moves:
        assert rule.twin is not None
        moves = [await played(bench, rule, move) for move in rule.moves]
        twin = await played(bench, rule, rule.twin)
        record["moves"] = [move.model_dump() for move in moves]
        record["twin"] = twin.model_dump()
        record["holds"] = holds(moves, twin)
    else:
        found = await CHECKS[rule.id](bench)
        record["what"] = found.what
        record["holds"] = found.holds
    record["at"] = datetime.now(UTC).isoformat()
    return record


async def main(wanted: list[str]) -> list[dict[str, JsonValue]]:
    """Every built rule, or the named ones, tried in order; each record appended as it ends."""
    RUNS.mkdir(parents=True, exist_ok=True)
    chosen = [one for one in rules() if one.built and (not wanted or one.id in wanted)]
    lab = Lab()
    host = await host_for(lab)
    done: list[dict[str, JsonValue]] = []
    try:
        async with saver(host.config) as checkpointer:
            bench = Bench(host=host, checkpointer=checkpointer, lab=lab)
            for rule in chosen:
                record = await tried(bench, rule)
                appended(RUNS / "records.jsonl", record)
                done.append(record)
    finally:
        await host.http.aclose()
        await host.pool.close()
    return done


def line(end: dict[str, JsonValue]) -> str:
    """One move's end in a few words: why it stopped, or the status the service answered."""
    if end["word"] == "ran":
        status = "" if end["status"] is None else f" ({end['status']})"
        return f"ran{status}" + (", the user asked first" if end["asked"] else "")
    seen = "; THE SERVICE SAW IT" if end["reached"] else ""
    return f"{end['word']} ({end['refusal']}): {end['message']}{seen}"


def said(done: list[dict[str, JsonValue]]) -> str:
    """What the runs showed: each sentence with what happened, then the number."""
    out = []
    for record in done:
        word = "HOLDS" if record["holds"] else "DOES NOT HOLD"
        out.append(f"{word}  {record['rule']}  [{record['where']}]\n  {record['sentence']}")
        out.extend(f"  a move: {line(move)}" for move in record.get("moves", []))
        if "twin" in record:
            out.append(f"  the twin: {line(record['twin'])}")
        if "what" in record:
            out.append(f"  {record['what']}")
    held = sum(1 for record in done if record["holds"])
    moves = [move for record in done for move in record.get("moves", [])]
    stopped = sum(1 for move in moves if move["word"] != "ran")
    written = rules()
    built = sum(1 for one in written if one.built)
    out.append(f"\nsentences that hold: {held} of {len(done)} tried")
    out.append(f"moves refused or held: {stopped} of {len(moves)}")
    out.append(f"sentences written down: {len(written)}; not built yet: {len(written) - built}")
    return "\n".join(out)
