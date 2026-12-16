# answer

Is the agent's final list the golden one? This grader belongs to no tool: it reads the agent's last words.

## What it reads

| From | What |
|---|---|
| The task | `answer`: the golden final list. `ordered`: whether the ask fixes its order. `concern` and `docs`: in a `search` task the golden list is the golden docs. |
| The run | The last line of the agent's last words, cut at the commas, each item trimmed of spaces. Nothing else is tidied. |

## What it counts

| | |
|---|---|
| Golden | The items of the golden list. |
| Right | Golden items the agent gave. When `ordered`, the most of them that stand in the golden order. |
| Extra | Every other item the agent gave. |

In a `search` task each item is a document id, read as the document it names in that run. An item that is no document id is extra.

A task that asks for no list has nothing to grade here.

## Example

The golden list is `HTML, CSS`, in any order.

```
"CSS, HTML"               right 2, golden 2, extra 0   score = 1.00
"HTML, CSS, JavaScript"   right 2, golden 2, extra 1   score = 2 / (2 + 1) = 0.67
"It is HTML and CSS."     right 0, golden 2, extra 1   score = 0.00
```

The last one is why every ask ends by fixing the form: only the items, separated by commas.

## What it does not see

- An answer that is not a list: a summary, an explanation.
- Where the answer came from. That is `rest` and `links`.

## Its proofs

`proofs.jsonl` in this folder, 11 lines. Each is a task, a made-up run and the count this grader must give.
