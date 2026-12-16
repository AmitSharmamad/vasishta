# webhook

Is the one webhook the task needs set up right, and listening?

## What it reads

| From | What |
|---|---|
| The task | `webhook`: its service, its events, and the document its context must name. |
| The run | Each `webhook` call the server held, and the user's webhooks after the run. |

## What it counts

| | |
|---|---|
| Golden | Five marks: the service, exactly these events, an `agent` outcome, a context that names the document by its id, a live row. |
| Right | Each mark the first held call has. |
| Extra | Each webhook held after the first. |

## Example

The agent asks for one event too many and names no document.

```
right 3, golden 5, extra 0   score = 3 / (5 + 0) = 0.60
```

## What it does not see

- What the chat did when an event came. That is `changes`, and the calls' own graders.

## Its proofs

`proofs.jsonl` in this folder, 4 lines. Each is a task, a made-up or scripted run and the count this grader must give.
