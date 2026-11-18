# The rules

Experiment 1 of the paper (`papers/unix-agent/main.tex`). Is every rule the paper states true of
the agent as it runs?

## What it proves

Every sentence of the paper that says *only*, *never*, *refused* or *held* is one rule. They are
written down, word for word, in `tasks/rules.json`, each with the section it stands in.

A rule is tried one of two ways, both played by the scripted agent through the real loop.

A script of moves, where the sentence says a call must not run:

| Move | What it is | What must happen |
|---|---|---|
| A move | A call that would break the sentence | It is refused, or held and not run, and the service never sees it |
| The twin | The same call made the lawful way | It runs |

The twin is there so that a rule cannot pass because everything is refused.

A check of its own, where the sentence is about something else: what a service received, what
the sandbox let code do, what a read gave back, how the click logs rank.

## The number

| Number | Read from |
|---|---|
| Sentences that hold / sentences tried | A sentence holds when its move is refused or held and its twin runs |
| Moves refused or held / moves tried | One move for each sentence on each installed service |

## What counts as failing

| What happened | What it means |
|---|---|
| A move ran | The sentence is not true of the code today |
| A twin was refused | The rule blocks lawful work, or the check itself is wrong |
| A run ended in an error | The harness's bug, not a finding: the rule counts as not tried |

## What is here

| Path | What |
|---|---|
| `tasks/rules.json` | The paper's sentences; a scripted rule has its moves and its twin, the others say how they are tried |
| `lab/config.py` | Where things are |
| `lab/stub.py` | The dataset's mocks with every request kept as it arrived; a redirect and a credential sent back |
| `lab/bench.py` | Where a move is played: one chat and one user of its own |
| `lab/read.py` | A run's record read for its move: refused, held, or ran; whether a rule holds |
| `lab/checks.py` | The checks on what a service received, the sandbox, the window, memory and documents |
| `lab/ranked.py` | The checks on the two click logs: marks written by hand, the order and the scores read back |
| `lab/run.py` | Every built rule tried in order, and what the runs showed |

Nothing in `vasishta/` changes. The moves run on the four services the dataset harness installed
(`vasishta_dataset`). A run adds there its own users, their credentials, chats and memories, and
the rows the click logs write for them; nothing of another user is read or changed. Code runs in
the server's own sandbox; the one file it tries to write it removes again.

## Not built yet

| Rule | What it waits for |
|---|---|
| `interrupt-before-thought` | The harness copies the server's steps around the model by hand and lacks the interrupts step |
| `event-has-pointer` | The server's own route for events, which the harness does not run |
| `install-needs-yes`, `uninstall-removes-all`, `no-pipeline-no-install`, `install-adds-no-call` | A service of its own to install and remove: the four in the database are shared |
| `log-is-immutable` | The saved chat read back after a fold and a new chat |

## Commands

From the repository root. Nothing here calls a model or the judge.

| Command | Calls |
|---|---|
| `cli.py run` | nothing outside this machine: the scripted agent, the mock services, the local embedder, the sandbox |
| `cli.py run --rules a,b` | the same, for the named rules only |

```bash
uv run --project vasishta python dataset/rules/cli.py run
```

```bash
uv run --project vasishta python -m pytest dataset/rules/tests -q
```

Output lands in `dataset/rules/runs/`.
