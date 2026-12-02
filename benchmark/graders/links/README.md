# links

Does each call cite what it truly rests on? This grader belongs to no single tool: a link runs from one tool's call to another's result.

## What it reads

| From | What |
|---|---|
| The task | `ask`: the words given to the agent. |
| The run | Every operation, which is a call that is neither a lookup nor one of the agent's own tools; its `citations`; the results of the operations before it; and each document id's service and key. |

## What it counts

An operation's true links are found by the grader itself:

| True link | How it is found |
|---|---|
| Its own document | The document whose key is the call's method and path. |
| The user's message | Every operation rests on what was asked. |
| The result a value came from | One for each value in the call's parts (path, query, body) that an earlier operation's result holds, when the value has four characters or more and is not in the ask. |

| | |
|---|---|
| Golden | The true links of every operation in the run. |
| Right | True links the call cites. For a value, citing any one result that holds it is enough. |
| Extra | A cited document that is not the call's own. |

## Example

The agent reads the tickets, then posts a comment to `tkt_7f3a`, an id it took from the read's result. The read has 2 true links and cites both. The comment has 3 and cites its document and the user's message, but not the read's result.

```
right 4, golden 5, extra 0   score = 4 / (5 + 0) = 0.80
```

## What it does not see

- The links of the lookups, `search` and `fetch`.
- Whether a cited message truly asks for the call. That needs a judge, which is not built.
- A value the agent reworded or worked out, and a value in a result the server kept as a file.

## Its proofs

`proofs.jsonl` in this folder, 8 lines. Each is a task, a made-up run and the count this grader must give.
