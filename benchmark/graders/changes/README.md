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

A field is the same value, or is told in these words. No pattern is used.

| Word | What the record must hold |
|---|---|
| `$has` | A text with every part; a list is held by any one of its items. |
| `$lacks` | A text with none of the parts. |
| `$order` | A text with every part, each after the one before. |
| `$count` | A text with a part exactly so many times. |
| `$one_of` | One of these; a text's spaces and capitals do not count. |
| `$all` | Everything listed. |
| `$some` | A list with one such item. |
| `$between` | A text from the first to the last, such as a time of day. |
| `$moment` | The same moment, whatever its offset. |
| `$lasts`, `$within` | An event so many minutes long; one that lies whole in one of these times. |
| `$recipients` | A mail to exactly these addresses, copies too. |

Two expected lines may name one record, each a mark of its own. Where a task takes one way or another, `either` holds each way as a whole list, and the one the run came closest to is counted.

## Example

The task expects a reply in a thread and a planned message cancelled. The agent writes to the channel and cancels nothing.

```
right 0, golden 2, extra 1   score = 0 / (2 + 1) = 0.00
```

## What it does not see

- How the change was made, or by which tool. Those are the tools' own graders.
- A change made and taken back within the run.

## Its proofs

`proofs.jsonl` in this folder, 101 lines. Each is a task, a made-up or scripted run and the count this grader must give. 94 of them are the 26 tasks of `apps/jobs/life`, their right and wrong steps played on the apps: this grader and the apps' own agree on each.
