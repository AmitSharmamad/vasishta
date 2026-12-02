# search

Did the agent's searches show it the documents the task needs?

## What it reads

| From | What |
|---|---|
| The task | `docs`: the golden docs, each by service and key. |
| The run | Every `search` call, and the hits in its result. |

## What it counts

| | |
|---|---|
| Golden | The task's golden docs. |
| Right | Golden docs that are among the hits of at least one search. |
| Extra | Each search whose hits hold no golden doc. A refused search showed nothing, so it counts. |

A task with no golden docs has nothing to grade here.

## Example

The golden docs are `GET /tickets` and `POST /tickets/{id}/comments`. The agent searches three times: one search shows the first, one shows the second, one shows neither.

```
right 2, golden 2, extra 1   score = 2 / (2 + 1) = 0.67
```

## What it does not see

- Whether the agent read or used what a search showed. That is `fetch` and `rest`.
- How the query was worded.
- A document the agent reached with no search, by a key it already knew: it was never shown, so it is not right here.

## Its proofs

`proofs.jsonl` in this folder, 7 lines. Each is a task, a made-up run and the count this grader must give.
