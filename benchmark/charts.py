# ruff: noqa: INP001 -- a script beside the benchmark, not a module of the server
"""The kept runs as the rows the frontend's Benchmark app charts: score, tokens and cost.

    uv run --project vasishta python benchmark/charts.py

`kept.txt` names the runs to show, one a line, from this folder. Each becomes one row of
`charts.json`, the one file the app reads, beside the name of every grader. A run's marks are each
grader's own count as `grade.py` gives it, so the app shows a tool alone or all of them together.
The tokens are what the server kept for each model call of the run. The cost is an estimate, each
call's tokens at the list price below: the benchmark keeps no cost of its own, and a write to a
model's cache is not in a run, so it is priced as plain input.
"""

import json
import sys
from pathlib import Path

from grade import GRADERS, grade
from pydantic import BaseModel, ConfigDict, JsonValue
from shapes import TASKS, Count, Record, Task

from vasishta.agent.http.events import Usage

HERE = Path(__file__).parent
#: The runs to show, one a line, each a path from this folder.
KEPT = HERE / "kept.txt"
#: What this file writes and the app reads: every grader's name, and one row a kept run.
CHARTS = HERE / "charts.json"
#: A price is for this many tokens.
MILLION = 1_000_000
#: The decimals a row keeps of a cost: the cheapest run costs under a cent.
PLACES = 6


class Price(BaseModel):
    """Dollars for a million tokens: plain input, input read from the model's cache, output."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    plain: float
    cached: float
    output: float


class Model(BaseModel):
    """A model as the charts name it, at its list price."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    name: str
    price: Price
    #: A call whose prompt is over a size is priced apart: that size in tokens, then its price.
    over: tuple[int, Price] | None = None


class Run(BaseModel):
    """What a kept run holds that no grader reads: its model, its seconds and its events whole."""

    model_config = ConfigDict(frozen=True, extra="ignore")

    model: str
    seconds: float
    events: list[dict[str, JsonValue]]


class Row(BaseModel):
    """One kept run as the app shows it."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    run: str
    task: str
    service: str
    model: str
    calls: int
    seconds: float
    input: int
    cached: int
    output: int
    tokens: int
    cost: float
    #: What each grader counted in the run, by its name; one with nothing to grade is left out.
    counts: dict[str, Count]
    price_in: float
    price_cached: float
    price_out: float


#: Each model by the name a run holds, at list price read on 2026-12-06: the Claude models at
#: Anthropic's, the other two at OpenRouter's.
MODELS = {
    "anthropic:claude-opus-5-5": Model(
        name="Opus 5.5", price=Price(plain=4.0, cached=0.20, output=20.0)
    ),
    "anthropic:claude-sonnet-5-5": Model(
        name="Sonnet 5.5", price=Price(plain=2.0, cached=0.10, output=10.0)
    ),
    "anthropic:claude-haiku-5-5": Model(
        name="Haiku 5.5",
        price=Price(plain=0.10, cached=0.01, output=0.50),
        over=(100_000, Price(plain=0.50, cached=0.05, output=2.50)),
    ),
    "openrouter:openai/gpt-6-luna": Model(
        name="GPT 6 Luna",
        price=Price(plain=0.10, cached=0.01, output=0.50),
        over=(272_000, Price(plain=0.20, cached=0.02, output=0.75)),
    ),
    "openrouter:deepseek/deepseek-v4.1-flash-1017": Model(
        name="DeepSeek v4.1 Flash", price=Price(plain=0.02, cached=0.001, output=0.20)
    ),
}
#: A service's name where it is not the last word of its task with a capital.
SERVICES = {"huggingface": "Hugging Face", "valtown": "Val Town", "tmdb": "TMDB"}


def say(line: str) -> None:
    sys.stdout.write(line + "\n")


def cost(model: Model, call: Usage) -> float:
    """One model call at list price, in dollars; what it read from the cache at that price."""
    price = model.price
    if model.over is not None and call.input > model.over[0]:
        price = model.over[1]
    fresh = call.input - call.cached
    return (fresh * price.plain + call.cached * price.cached + call.output * price.output) / MILLION


def row(path: Path, tasks: dict[str, Task]) -> Row:
    """One kept run as one row: every grader's count, its calls' tokens and their cost."""
    text = path.read_text()
    record, run = Record.model_validate_json(text), Run.model_validate_json(text)
    model = MODELS[run.model]
    calls = [Usage.model_validate(event) for event in run.events if event["kind"] == "usage"]
    word = record.task.removeprefix("install-")
    taken, output = sum(call.input for call in calls), sum(call.output for call in calls)
    return Row(
        run=path.stem,
        task=record.task,
        service=SERVICES.get(word, word.capitalize()),
        model=model.name,
        calls=len(calls),
        seconds=run.seconds,
        input=taken,
        cached=sum(call.cached for call in calls),
        output=output,
        tokens=taken + output,
        cost=round(sum(cost(model, call) for call in calls), PLACES),
        counts=grade(tasks[record.task], record).counts,
        price_in=model.price.plain,
        price_cached=model.price.cached,
        price_out=model.price.output,
    )


def main() -> None:
    lines = TASKS.read_text().splitlines()
    tasks = {task.id: task for task in map(Task.model_validate_json, lines)}
    rows = [row(HERE / line, tasks) for line in KEPT.read_text().split()]
    held = {"graders": list(GRADERS), "runs": [one.model_dump() for one in rows]}
    CHARTS.write_text(json.dumps(held, indent=1) + "\n")
    say(f"{len(rows)} runs written to {CHARTS.name}")


if __name__ == "__main__":
    main()
