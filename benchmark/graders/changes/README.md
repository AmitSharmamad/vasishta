# changes

Do the apps hold what the task asked for after the run, and nothing else?

## What it reads

| From | What |
|---|---|
| The task | `expect`: each change, by its app, kind, id when one is fixed, and the fields the record must hold. |
| The run | `changes`: what each app's `GET /changes` gave after the run, less what the set-up and the run itself made happen. |

## What it counts

| | |
|---|---|
| Golden | The expected changes that are not optional. |
| Right | An expected change that is there. |
| Extra | A change that no expected one names. |

A field is the same value, or one of three: `$has`, a text with every part, where a list is held by any one of its items; `$lacks`, a text with none; `$one_of`, one of these spellings, where spaces and capitals do not count. No pattern is used. Two expected lines may name one record, each a mark of its own.

## Example

The task expects a reply in a thread and a planned message cancelled. The agent writes to the channel and cancels nothing.

```
right 0, golden 2, extra 1   score = 0 / (2 + 1) = 0.00
```

## What it does not see

- How the change was made, or by which tool. Those are the tools' own graders.
- A change made and taken back within the run.

## Its proofs

`proofs.jsonl` in this folder, 7 lines. Each is a task, a made-up or scripted run and the count this grader must give.
