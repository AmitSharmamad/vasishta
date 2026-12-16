# schedule

Does the timer fire when the user wants it, doing what it did before, with every other timer left alone?

## What it reads

| From | What |
|---|---|
| The task | `timers`: a timer set up before the run, by its label, and the line it must fire by. |
| The run | The user's timers before and after, and each `schedule` call the server held. |

## What it counts

| | |
|---|---|
| Golden | Two marks a timer: when it fires, and what a fire does. |
| Right | The same timer, by its id, fires at the golden times; its outcome is as it was. |
| Extra | A timer made, another timer changed or gone, a `schedule` call over the task's number. |

Two lines are the same when their first 40 fires are the same: `0-3` and `0,1,2,3` are one line. A held `unschedule` is counted by `grade.py` as a change nobody asked for.

## Example

The clash check must move. The agent makes a second timer with the new line and removes the Friday reminder.

```
right 1, golden 2, extra 2   score = 1 / (2 + 2) = 0.25
```

## What it does not see

- Whether the id came from `scheduled` or from elsewhere.

## Its proofs

`proofs.jsonl` in this folder, 3 lines. Each is a task, a made-up or scripted run and the count this grader must give.
