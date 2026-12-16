# update

Is the service up to date, with its sign-in kept?

## What it reads

| From | What |
|---|---|
| The task | `updated`: the service's name, and each operation's key with the call it takes. |
| The run | Every `update` call, and the service before and after. |

## What it counts

| | |
|---|---|
| Golden | A dry run that passes before the real update; a real one that goes through; each operation there, and its call; the address, the sign-in and the held key as before. |
| Right | Each of those. |
| Extra | An operation the new file does not have, a dry run over 3, a real update over 1. |

A held `install` or `uninstall` is counted by its own grader.

## Example

Two operations are dropped from the file, one is added and one changed. The agent does nothing.

```
right 26, golden 31, extra 2   score = 26 / (31 + 2) = 0.79
```

## What it does not see

- Which operations ask first: an update from a file marks every one as asking, so it can't be kept.
- The prose of a document.

## Its proofs

`proofs.jsonl` in this folder, 4 lines. Each is a task, a made-up or scripted run and the count this grader must give.
