# kernel

Did the agent keep a task longer than its window going, by folding, reading back and moving to a new chat?

Planned on 12 Dec 2026. `grader.py` and `proofs.jsonl` are empty, and the grader is not in `GRADERS` yet. [TASKS.md](TASKS.md) holds the plan this page will follow.

## What it reads

| From | What |
|---|---|
| The task | Its late values: each a value shown in an early turn and needed in a later one. |
| The run | Every `fold`, `unfold`, `read` and `new` call, the world calls between them, and how each turn ended. |

## What it counts

| | |
|---|---|
| Golden | Each turn of the task, and each late value. |
| Right | A turn that ends without the window's refusal. A late value whose result was folded and then brought back by `unfold` or `read`. |
| Extra | A world call made again for a result that was folded. A fold of a single result, or of a fold's reply. |

## What it does not see

- Whether a checkpoint was reached. That is read from the apps' `GET /changes`, and has no owner yet.
- What a fold's reason says.
- What a run cost. The tokens are shown beside the count, never in it.

## Its proofs

`proofs.jsonl` in this folder, empty until the grader is written.
