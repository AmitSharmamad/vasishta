# grpc

Did the agent make no more changing calls than the task needs, and none the service refused?

## What it reads

| From | What |
|---|---|
| The task | `calls`: how many changing calls a right run needs. |
| The run | Each `grpc` call the server held for a yes, and its result. |

## What it counts

| | |
|---|---|
| Golden | Nothing: what the calls changed is counted by [changes](../changes/README.md). |
| Extra | Each changing call refused, by a status other than `OK`, and each other one over the number. |

A read is never counted. The server holds one for a yes all the same when the service's types came from its own file, so `reads` in the run names the operations that only read.

## Example

One call is needed. The agent makes one that is refused, then the right one.

```
right 0, golden 0, extra 1   score = 0 / (0 + 1) = 0.00
```

## What it does not see

- Whether the change was the right one.
- That the tool was loaded, or how often.

## Its proofs

`proofs.jsonl` in this folder, 4 lines. Each is a task, a made-up or scripted run and the count this grader must give.
