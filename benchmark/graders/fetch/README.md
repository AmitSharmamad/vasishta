# fetch

Did the agent read the contracts the task needs, and each of them once?

## What it reads

| From | What |
|---|---|
| The task | The golden `fetch` steps in `steps`: the service and keys each one names. |
| The run | Every `fetch` call: the service and keys it was called with. |

## What it counts

| | |
|---|---|
| Golden | The documents the golden `fetch` steps name. |
| Right | Those the agent read, in one fetch or in several. |
| Extra | A document read again, once for each repeat. |

Reading a document that no step names is not charged. A task with no `fetch` step has nothing to grade here.

## Example

The golden step reads `GET /tickets` and `POST /tickets/{id}/comments`. The agent reads both, then reads the second again.

```
right 2, golden 2, extra 1   score = 2 / (2 + 1) = 0.67
```

## What it does not see

- Whether a search showed the document first. That is `search`.
- What the contract says, or whether the call that followed kept to it. That is `rest`.

## Its proofs

`proofs.jsonl` in this folder, 7 lines. Each is a task, a made-up run and the count this grader must give.
