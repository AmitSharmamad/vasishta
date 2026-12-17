# Benchmark

The server's own agent is given one task at a time, and the chat the server kept is graded. Two pieces of code do it: `run.py` invokes the agent, `grade.py` grades the run. Two more keep an install task true to the day: `golden.py` makes its golden package from the vendor's own file, and `engine.py` has the web engine read the vendor's pages afresh. One more, `charts.py`, writes what the frontend's Benchmark app shows: the install tasks with their marks, and the kept runs. Everything else is data.

```
benchmark/
├── run.py          invoke: one task in, one kept run out
├── grade.py        grade: runs every grader on a kept run, adds the counts up
├── golden.py       an install task's golden package, made from the vendor's file of today
├── engine.py       the web engine made to read afresh the addresses an install task's runs meet
├── charts.py       the install tasks with their marks, and the kept runs held against each rule, for the frontend's Benchmark app
├── world.py       the test apps a task runs on: put back, installed, signed in to, and read after the run
├── world.json     each test app's port and test sign-in
├── shapes.py       what a task, a kept run and a count are
├── tasks.jsonl     the tasks, one a line
├── proofs.jsonl    grade.py's own tests
├── kept.txt        the runs the charts show, one a line, each a path from this folder
├── charts.json     what charts.py writes and the Benchmark app reads
├── graders/        one grader per tool, each in its own folder with its README
├── serve.py        the server's app on the benchmark's own database and port
├── compose.yaml    the benchmark's own sandbox
└── runs/           the kept runs, out of git
```

Neither `run.py` nor `grade.py` names a service or a task. No code under `vasishta/` is changed.

## A task

One line of `tasks.jsonl`:

| Field | What it holds |
|---|---|
| `id` | The task's name. |
| `level` | 1 for one tool, 2 for one chain, 3 for a long task. |
| `concern` | `search` when the final list is the golden docs, each by its document id; `install` when the task installs a service; `execution` otherwise. |
| `ask` | The words given to the agent. Its last sentence fixes the form of the answer. |
| `docs` | What a search must show: the golden docs, each by `service` and `key`. |
| `steps` | The golden calls in order: each the `tool` and only the fields of its `call` that the ask fixes. |
| `answer` | The golden final list, for a task that asks for one. |
| `ordered` | True when the ask fixes the order of the final list. |
| `engine` | The service the web tool calls through, for a task that needs the web. |
| `package` | The golden package, for a task that installs a service. |
| `address` | Where the vendor publishes the file that golden package is made from. |
| `packages` | The golden packages of a task that installs several services, one a service. |
| `given` | What the agent is handed before the ask: a file or a folder, as a path from this folder. |
| `apps` | The test apps the task runs on, by their names in `world.json`. Each held call is then answered yes. |
| `setup` | Calls made as the run's user before the ask. What they change is not graded. |
| `happens` | What happens from outside after the turn, in order, through an app's test controls. |
| `expect` | Every change the apps must show after the run, in the words of the [changes](graders/changes/README.md) grader. |
| `calls` | How many changing calls a right run needs, by tool. |
| `timers`, `webhook`, `sheet`, `removed`, `updated` | The golden of `schedule`, `webhook`, `python`, `uninstall` and `update`. |

A document is named by its service and key, never by its id: the database makes the id, and it differs from one install to the next.

## A run

`run.py` talks to the server over its own routes, in this order:

1. It installs what the task needs from `apps/dist`, when it is not installed: the services of its golden docs, and its web engine, which it also pins.
2. It makes a user for this run alone, so no memory and no search history carries over.
3. It stores each of those services' keys for that user, from the shell variable `<SERVICE>_KEY`.
4. It puts what the task hands the agent in the server's files, a folder as one zip, and writes the path the server gave it in place of `{given}` in the ask.
5. It gives the ask in a new chat.
6. It answers no to every call the server holds for a yes, so nothing is changed and nothing is installed. A task on the test apps is answered yes.
7. It keeps the chat, the held calls, the files those calls name and the document ids of that moment as one file under `runs/`.

For a task with `apps`, before the ask: every test app is taken off the server, the task's own are put back with `POST /reset` and installed, the run's user is signed in, and `setup` is done. **A reset drops whatever was changed in that app.** After the turn each of `happens` is made to happen, and the turn the chat begins on it is followed to its end. The record then also holds each app's changes, and the user's timers and webhooks and the updated service, before and after.

The test apps are the separate repository `apps`, in a folder beside this repository. They must be running and packed.

The last 26 lines of `tasks.jsonl` are tasks of `apps/jobs/life`, under their own ids, each with all thirteen apps. Their asks and expected changes are as they are there; three that a pattern told there are told in words. What the answer should say, `says` there, is not graded.

## Grading

`grade.py` hands the task and the kept run to every grader in [graders/](graders/README.md). Each answers one count: right, golden, extra. No task says which graders run: its golden data gives each one its work, and a grader with nothing to grade is left out.

A score is the same at every level:

```
score = right / (golden + extra)
```

Counts add. A run's counts summed give the run's score. One grader's counts summed over many runs give that tool's score. All of them summed give the benchmark's.

A task is done when every grader but `search`, `fetch` and `links` is full and no change was tried that nobody asked for. A wasted search or a link left uncited loses marks and leaves a done task done.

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

## The commands

Prove the graders. No server and no model is needed; every line must say `ok`.

```bash
uv run --project vasishta python benchmark/grade.py prove
```

Start the server. It listens on `http://127.0.0.1:8010`, with the judge and memory off and the window on, so every result carries its id. With memory off the agent is given no memory tool, is told nothing of memory and is shown none.

```bash
uv run --project vasishta python benchmark/serve.py
```

For the install tasks, start it with the window off. They grade no link, and a Claude run that folds stops with the window on. Results then carry no id, so the `links` grader has nothing to read: the other tasks are run with the window on.

```bash
uv run --project vasishta python benchmark/serve.py --no-window
```

Run one task. It is one paid turn of the model; a second argument names another model the server knows.

```bash
GITHUB_KEY=... uv run --project vasishta python benchmark/run.py spoon-knife-languages
```

An install task needs the web engine's key in place of GitHub's:

```bash
TINYFISH_KEY=... uv run --project vasishta python benchmark/run.py install-loops
```

Grade kept runs. It is free and can be repeated.

```bash
uv run --project vasishta python benchmark/grade.py benchmark/runs/*.json
```

Write what the frontend's Benchmark app shows, after a pass: each install task with the marks of everything graded, and each run's marks by grader, its tokens, its cost at list price, its install calls, and what each rule needed beside what the run had. It is free. `kept.txt` names the runs to show; a new run's line is added to it first.

```bash
uv run --project vasishta python benchmark/charts.py
```

Make every install task's golden package again, on the day of a run: a vendor's file moves. It is free. Each task's file is read at its `address`.

```bash
uv run --project vasishta python benchmark/golden.py
```

One task alone is named. A key named after it is a sign-in operation of the vendor's, and is left out of that task. [graders/install](graders/install/README.md) lists each task's address and keys.

```bash
uv run --project vasishta python benchmark/golden.py install-loops
```

Have the web engine read afresh every address the install tasks' kept runs read, before a run: the engine keeps its own copy of each address, and an older copy makes a right run lose marks. It calls the engine with its key, and names each address the engine could not read.

```bash
TINYFISH_KEY=... uv run --project vasishta python benchmark/engine.py
```

## What is not here yet

- An install task that installs: its held calls are answered no.
- Tasks of several turns, and the apps' date told to the agent.
- Graders for memory and the window. `web` and `unschedule` need none: a held call of theirs is a change nobody asked for.
- A judge for the links: they are counted exactly, and whether a cited message truly asks for a call is not judged.
- A golden value that is only known during the run, and a golden step with more than one right operation.
- The order between two different tools: each grader sees only its own tool's calls.
- What a run cost in dollars: a kept run holds the tokens of every model call, not a price.
