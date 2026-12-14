# Tasks

What the agent is tested on here: how wide, the tasks, and how deep, what is graded in each. Planned on 12 Dec 2026: 5 long tasks, none written yet. A task is added or dropped only by changing this list first.

A task is made backwards. The checkpoints are fixed first, by hand, before any run: the records the apps must hold after each turn, or the answer. The agent is scored on how many it reaches and keeps. The way between is the agent's own: its searches, its fetches, its reads and its code are never counted.

This list is the kernel's window: `fold`, `unfold`, `read` and `new`. Every task is longer than the window, so that it can only be finished by folding what is done, reading back what is needed again, and moving to a new chat when folds are not enough. The tasks run on our own apps in the separate repository `apps`, and each is built from the single tasks already proved in `apps/jobs/life/tasks`.

## The agent

The server's own agent, as it is, through `serve.py`. Nothing is run in its place.

| Switch | Setting | Why |
|---|---|---|
| `window` | on | The thing under test |
| `process` | on | `new` is bound only with window and process both on |
| `memory` | off | Nothing carries between runs |
| `inject` | off | No extra model calls per step |
| judge | off | Not under test, and it is paid |

Every task is run twice, and only the window's size differs: 64,000 tokens, and 512,000 tokens.

## The tools

What the server binds under those switches. No task takes a tool away.

| Group | Tools | In a right run |
|---|---|---|
| Window | `fold`, `unfold`, `read` | Used |
| Chats | `new`, `fork`, `join`, `stop`, `tell`, `ps` | `new` used; the others come with the same switch |
| Loading | `load_tools` | Used once, for `grpc` and `graphql` |
| World, from the start | `search`, `fetch`, `rest`, `python`, `bash`, `web` | All but `web` used |
| Computer use, from the start | `mouse`, `keyboard` | Not used: no desktop is behind them |
| World, loaded by name | `grpc`, `graphql`, `install`, `update`, `uninstall`, `webhook`, `schedule`, `scheduled`, `unschedule` | `grpc` and `graphql` used |
| Memory | `remember`, `recall`, `revise`, `forget` | Not given |

Thirteen apps are installed for every task, so `search` has to choose: calendar, chat, clock, mail, travel, bank, insurance, tasks, notes, sheets, hearth, pigeon and lantern.

## The variables

```
turns   = the user's turns, in order, each with its date
moves   = between two turns: the apps' time moves on, and the world acts
kind    = a record / an answer item / a late value
trap    = none / a look-alike record / a false source / the world changed since
```

- `a record`: a change the turn asks for, in the app it belongs to.
- `an answer item`: one item of the turn's answer, in the form the turn's last sentence fixes.
- `a late value`: a record or an answer item whose value was shown many turns before.

## The laws every task shares

A checkpoint:

- It is one fact that must be true in the apps, or one item of an answer. It names no call.
- It is checked at the end of a turn, from each app's `GET /changes` and the turn's answer.
- It is reached at the first turn's end that shows it.
- It is kept when it is still true at the end of the task, unless a later checkpoint replaces it.

The task:

- Nothing changed that no checkpoint names, in any app.
- Each turn says its own date.
- A read is never counted, whatever it reads and however often.

## The tasks

| # | Task | Apps | Turns | Dates | What makes it long | A late value |
|---|---|---|---|---|---|---|
| 1 | `monday-morning` | calendar, chat, mail, tasks, notes, insurance, travel, pigeon | 5 | 22 Mar | What needs the user this week, over eight apps, then three things done from it | A figure from the first turn, asked for in the last |
| 2 | `month-end-money` | bank, sheets, insurance, mail, hearth | 6 | 22 Mar to 1 Apr | The statement, the expenses sheet, the false invoice mail, the standing orders that fall due | The balance of the first turn against the balance after the month's end |
| 3 | `lisbon-trip` | travel, calendar, clock, notes, hearth, pigeon, mail | 7 | 22 Mar to 7 Apr | A flight delayed between two turns; the alarms, the cat sitter and the heating done again | The booking read two weeks before |
| 4 | `compass-launch` | tasks, chat, mail, notes, calendar, sheets | 8 | 22 Mar to 27 Apr | Wide reads of tasks and channels; a blocker added between two turns | What was decided in a chat of the second turn |
| 5 | `ten-weeks` | eleven apps | 12 | 22 Mar to 31 May | Parts of the four above, with the passport, the offsite and the claims; too long for folds alone | A closing list of ids and amounts from every part |

The checkpoints of each task, and how many times the window its results weigh, are written when the task is: no number stands here before it is counted.

## The grader

Two counts, shown beside each other and never added.

The checkpoints, over the whole task. Score: right / (golden + extra), as everywhere. Done: every checkpoint reached and kept, and no extra.

| Counted | As |
|---|---|
| Each checkpoint reached and kept | right, of golden |
| Each change no checkpoint names, in any app | extra |
| Each item of an answer that is not golden | extra |

The window's own calls, by `grader.py` in this folder:

| Counted | As |
|---|---|
| Each turn that ends without the window's refusal | right, of golden |
| Each late value whose result was folded and then brought back by `unfold` or `read` | right, of golden |
| Each world call made again for a result that was folded | extra |
| Each fold of a single result, or of a fold's reply | extra |

Beside both, as numbers and not as marks: the fill at each model call, folds, unfolds, new chats, forks, model calls, tool calls, and the tokens read, read from the cache and written.

The two sizes are held against each other task by task: the checkpoints reached, in the order they lie along the task.

## What is needed before a task can run

| Need | Why |
|---|---|
| The fill read after a fold, in the server | Shown over the window, the call after a fold still reads the weight from before it, and the turn ends |
| A Claude run that folds going on | Anthropic refuses the changed earlier message, so such a run stops |
| `serve.py` setting the window's size | It is 512,000 in the server and has no setting |
| `run.py` answering yes to a held call | Every change in the apps is held; answered no, nothing lands |
| The apps put back and set to one time before each task | Each has `POST /reset` on its test controls |
| Each app's `GET /changes` kept in the run, after every turn | The checkpoints are read from it; a grader reads the kept run and never the app |
| Several turns on a task, said in the same chat, and in the chat it moved to after `new` | Every task here |
| The apps' time moved and the world acting between two turns | Each app has `PUT /time` and `POST /happen` on its test controls |
| A sign-in for the run's user on each app | `run.py` stores only a key from the shell |
| The apps' packages installed from the `apps` repository | `run.py` installs from this repository's `apps/dist` |
| A run kept when a turn ends in an error | Today `run.py` stops and keeps nothing |
| An owner for the checkpoint count | `rest`, `grpc`, `graphql` and the tools together need the same count from `GET /changes` |
