# python

Is the sheet the user asked for there, with the right lines and a total that is a sum?

## What it reads

| From | What |
|---|---|
| The task | `sheet`: its lines and its total. |
| The run | The last `.xlsx` file a run of `python` or `bash` left. |

## What it counts

| | |
|---|---|
| Golden | The sheet, each line, and the total. |
| Right | The sheet is there; a golden line is in it; the total is a formula `SUM` over one stretch of its column that adds up to the golden total. |
| Extra | Any other number in that column. |

The column graded is the one that holds the most golden lines. A minus sign does not count. Calls are never counted, however many.

## Example

The agent counts the failed payment too and types the total.

```
right 5, golden 6, extra 2   score = 5 / (6 + 2) = 0.63
```

## What it does not see

- A total written as another formula, such as `C2+C3`: it counts as missing.
- A sheet in another form than `.xlsx`.
- What the answer says. That is `answer`.

## Its proofs

`proofs.jsonl` in this folder, 3 lines. Each is a task, a made-up or scripted run and the count this grader must give.
