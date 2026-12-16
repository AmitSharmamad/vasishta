# graphql

Did the agent make no more changing calls than the task needs, and none the service refused?

## What it reads

| From | What |
|---|---|
| The task | `calls`: how many changing mutations a right run needs. |
| The run | Each `graphql` call the server held for a yes, and its result. |

## What it counts

| | |
|---|---|
| Golden | Nothing: what the calls changed is counted by [changes](../changes/README.md). |
| Extra | Each changing mutation refused, by `errors` in the answer, under status 200 too, and each other one over the number. |

The server takes one field a document, so one call is one mutation.

## Example

One mutation is needed. The agent makes one that is refused, then the right one.

```
right 0, golden 0, extra 1   score = 0 / (0 + 1) = 0.00
```

## What it does not see

- Whether the change was the right one.
- That the tool was loaded, or how often.

## Its proofs

`proofs.jsonl` in this folder, 2 lines. Each is a task, a made-up or scripted run and the count this grader must give.
