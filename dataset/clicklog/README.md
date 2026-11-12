# Click log: the gate

Is a click a true label (S1), and is naming a memory a true use (M1)? Everything else planned for
the click logs waits on the answer.

The agent runs as the server runs it. Nothing in `vasishta/` changes, and nothing of the
intent-backtracking experiment: its files are imported and read, its database is never opened.

## What is here

| Path | What |
|---|---|
| `tasks/corpus.json` | The 100 services (10 to 300 operations each) from `~/ai/fas-apis`, the two live ones, what is left out |
| `tasks/memories.json` | 33 memories to seed: 12 gold, 12 near, 3 wrong, 6 generic |
| `tasks/memory_tasks.json` | 15 memory tasks: 12 that need one memory, 3 that need none |
| `lab/corpus.py` | Installs the services, each pointed at this machine; `sized` counts what would be embedded |
| `lab/stub.py` | The dataset's mocks plus one catch-all that records every call nothing serves |
| `lab/gold.py` | Gold operations (the dataset's 24 tasks, read where they are), gold memories, the done check |
| `lab/record.py` | Keeps what a real model was handed at each call; the reference agent |
| `lab/run.py` | One task, one chat, one fresh user; the record holds all the scoring needs |
| `lab/score.py` | S1 and M1 from the records |
| `lab/removal.py` | Plays a step again with the cited thing taken out |

## Services

The world is the product's: four services the user connected, the rest installed and never connected.

| Kind | Which | Answered by |
|---|---|---|
| Connected, real spec | github, slack | the dataset's mocks and five operations added in `lab/stub.py`; 404 for a real operation neither has |
| Connected, own | mail, engine | the dataset's mocks |
| Not connected | the other 99 | the catch-all: 401, not connected |

A call on a real github or slack operation the mocks lack is the harness's gap, not the agent's
mistake: the score counts such clicks apart and leaves them out of precision.

No call reaches a vendor: every service's address is `http://127.0.0.1/<name>`.

## Commands

From the repository root. `--embedder` is `local`, `openai-small` or `openai-large`; each has a
database of its own (`vasishta_clicklog_<embedder>`), because a memory keeps no record of the
model that embedded it.

| Command | Calls |
|---|---|
| `cli.py dry` | nothing |
| `cli.py setup --schema-only` | nothing; makes the empty database |
| `cli.py setup` | the embedder: every operation once, then the 33 memories |
| `cli.py run --dry-run ...` | nothing; says the runs and about how many calls |
| `cli.py run --models oracle` | the embedder only |
| `cli.py run --models <name> --judge on\|off\|both` | the model, the embedder, the judge when on |
| `cli.py score` | nothing |
| `cli.py removal --dry-run` | nothing |
| `cli.py removal` | the model, once per sampled step |

```bash
uv run --project vasishta python dataset/clicklog/cli.py --embedder openai-small dry
```

```bash
uv run --project vasishta python -m pytest dataset/clicklog/tests -q
```

The with-log arm ranks by the server's rule: a document the user's calls rested on after a search
like this one scores a quarter more. How alike is alike belongs to the embedder: `cli.py alike`
measures it on the gate's real queries, and `EMBEDDERS` in `lab/config.py` keeps the number.

Output lands in `dataset/clicklog/runs/`, which git ignores.
