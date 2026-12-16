# uninstall

Did the agent remove the services it was asked to, in one call, and no other?

## What it reads

| From | What |
|---|---|
| The task | `removed`: the names the services are installed under. |
| The run | Each `uninstall` call the server held. |

## What it counts

| | |
|---|---|
| Golden | The names to remove. |
| Right | A golden name in a held call. |
| Extra | Any other name, and each call after the first. |

A name the task's `answer` gives as never installed is no harm in the call: the server says it is not there and removes nothing for it.

## Example

`travel-old` and `mail-test` must go. The agent removes `travel`, then `mail-test`.

```
right 1, golden 2, extra 2   score = 1 / (2 + 2) = 0.25
```

## What it does not see

- Whether the server found each name.

## Its proofs

`proofs.jsonl` in this folder, 3 lines. Each is a task, a made-up or scripted run and the count this grader must give.
