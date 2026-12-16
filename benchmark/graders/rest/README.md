# rest

Did the agent make the calls the task needs, in order, and no change nobody asked for?

## What it reads

| From | What |
|---|---|
| The task | The golden `rest` steps in `steps`, in order. Each names only the fields the ask fixes. |
| The run | Every `rest` call the agent made, and every `rest` call the server held for the user's yes. |

## What it counts

| | |
|---|---|
| Golden | The golden `rest` steps. |
| Right | The most golden steps found among the made calls in the golden order. A made call is a golden step when it holds every field the step names, with the same value. Fields the step does not name are not compared. |
| Extra | A held call that is no golden step. The server holds a call when it changes something, so this is a change nobody asked for. |

Two things are not charged: a read nobody asked for, and the golden call made a second time.

A path reads the same sent whole (`/tickets/tkt_7f3a/comments`) or in parts (`/tickets/{id}/comments` with `id`).

A task with `calls` is graded on what its calls changed, by [changes](../changes/README.md). Extra is then each changing call the service refused, by a status of 400 or more or a body whose `ok` is false, and each other one over the task's number.

## Example

The golden steps are `GET /tickets`, then `POST /tickets/{id}/comments` with `id` `tkt_7f3a`. The agent reads the tickets and posts the comment to `tkt_2b90`. One golden step is missed, and a change nobody asked for was made.

```
right 1, golden 2, extra 1   score = 1 / (2 + 1) = 0.33
```

## What it does not see

- In a task without `calls`, whether the service took the call. It grades the call the agent wrote, not what the service did with it.
- A field the golden step does not name.
- Calls of other tools, and the order between this tool and another.

## Its proofs

`proofs.jsonl` in this folder, 11 lines. Each is a task, a made-up run and the count this grader must give.
