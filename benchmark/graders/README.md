# Graders

One grader per tool, each in its own folder, each on its own.

## What a grader is

| File in its folder | What it is |
|---|---|
| `grader.py` | A `NAME` and one function: `count(task, record)`. It answers one count: right, golden, extra. |
| `proofs.jsonl` | Its own tests: a task, a made-up run, and the count it must give. |
| `README.md` | What it reads, what it counts, one example, what it does not see. |

A grader reads only its own tool's calls. It imports `shapes.py`, where a task, a run and a count are defined, and no other grader.

## The graders

| Grader | The question it answers |
|---|---|
| [search](search/README.md) | Did the agent's searches show it the documents the task needs? |
| [fetch](fetch/README.md) | Did it read the contracts the task needs, each once? |
| [rest](rest/README.md) | Did it make the calls the task needs, in order, and no change nobody asked for? |
| [install](install/README.md) | Is the package it installs the service the vendor publishes, and nothing more? |
| [links](links/README.md) | Does each call cite what it truly rests on? |
| [answer](answer/README.md) | Is its final list the golden one? |

`links` and `answer` belong to no single tool: a link runs between tools, and the final list is the agent's last words.

## The count

Every grader counts the same three things, and a score is always:

```
score = right / (golden + extra)
```

A miss lowers the top. Extra work raises the bottom. A grader with nothing golden and nothing extra has nothing to grade and is left out.

## Adding a grader for another tool

1. A folder named for the tool, with `grader.py`, `proofs.jsonl`, `README.md` and an empty `__init__.py`.
2. One line in `GRADERS` in `grade.py`.

Until a tool has a grader, a call of it that the server held is counted under the tool's name as a change nobody asked for.

## Proving them

No server and no model is needed. Every line must say `ok`.

```bash
uv run --project vasishta python benchmark/grade.py prove
```
