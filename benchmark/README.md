# Benchmark

The server's own agent, run on a place of its own: its own database, sandbox and folders, with the judge, the window and memory injection off. No code under `vasishta/` is changed for it.

## The three pieces

| Piece | What | Where |
|---|---|---|
| Database | `vasishta_bench`, on the same Postgres as the live one | made once, with the commands below |
| Sandbox | The container `vasishta-bench-sandbox`, from the server's image | `compose.yaml` |
| Server | The server's app on port 8010 | `serve.py` |

`serve.py` loads the server's settings as its environment gives them and changes only these: the database, the sandbox's name, the three folders (`files`, `out`, `apps`, kept in this folder), the port, and the three switches. It then starts the app with the server's own functions.

## Set up once

From the repo's root. The database:

```bash
docker exec vasishta-world-postgres psql -U vasishta -d postgres -c "CREATE DATABASE vasishta_bench"
```

```bash
docker exec -i vasishta-world-postgres psql -U vasishta -d vasishta_bench -v ON_ERROR_STOP=1 -q < vasishta/src/vasishta/world/init.sql
```

```bash
docker exec -i vasishta-world-postgres psql -U vasishta -d vasishta_bench -v ON_ERROR_STOP=1 -q < vasishta/src/vasishta/agent/init.sql
```

The sandbox:

```bash
docker compose -f benchmark/compose.yaml up -d
```

## Run the server

```bash
uv run --project vasishta python benchmark/serve.py
```

It listens on `http://127.0.0.1:8010` and takes the same routes as the live server.

## A task, and how it is graded

`tasks/slack.jsonl` holds one task a line: the words given to the agent, the changes Slack must show afterwards, and the gold calls that make them. A message is named by its key in the dataset, never by a Slack id. How to write a task, with no code, is in `TASKS.md`.

A run passes when every expected change is among the differences between Slack and the loaded records, and no other difference is left. No model grades anything. The differences are then undone, so the next run starts from Slack as loaded.

A run is also graded on its calls, by `calls.py`, which knows no service and no task. A gold call is written as the chat holds a tool call: the tool's name, and what it was called with, with our keys in place of ids. The agent's calls are split in two: its lookups, `search` and `fetch`, and its operations, every other call. The run's record says three things under `golden`: how many of the gold operations a search listed or a fetch read; how many gold calls were made in the gold order, their arguments aside; and how many were made in that order with the gold arguments. A call in between is not graded.

Prove the grader, with no model: for each task, doing nothing must fail, the gold calls must pass, and the gold calls with one change nobody asked for must fail.

```bash
SLACK_BOT_TOKEN=xoxb-... PYTHONPATH=dataset/services/slack uv run --project vasishta python benchmark/grade.py prove
```

Run the agent on a task. The server must be up; each run is one paid turn of the model it is set to.

```bash
SLACK_BOT_TOKEN=xoxb-... PYTHONPATH=dataset/services/slack uv run --project vasishta python benchmark/run.py react-inc-214
```

The run signs the benchmark's user in, installs Slack as a service that signs in with the bot token, gives the task in a new chat, says yes to each ask that names Slack and no to any other, reads the whole chat back, grades, and undoes. Its record, with every event of the chat, is kept under `runs/`.

The record also says what the run cost: the model the server ran it on, the seconds the turn took, the model's calls, the tokens it read, read from its cache and wrote, and the cost in dollars at that model's price in `PRICES` in `run.py`. A model with no price there has no cost in its record.

Known limits: only channels the loader is a member of are read back, and whatever this workspace held before the load is left alone. A task that only asks a question changes nothing, so reading Slack back cannot tell it from a run that did nothing: the proof stops on such a task, which is why it is last in the file, and only the grading of calls says anything of it.

## What stays the server's

- The model and its key, the embedder and the master key come from `vasishta/.env`.
- The first sign-up is the admin's, at `/setup`, under the address the server's settings name.
- The citation rules, the memory tools and the asks before a call are part of the agent and stay on.
