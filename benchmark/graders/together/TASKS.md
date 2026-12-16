# Tasks

What the agent is tested on here: how wide, the categories, and how deep, what is graded in each. Planned on 12 Dec 2026: 20 tasks, one written, `invoice-paid`. A task is added or dropped only by changing this list first.

A task is made backwards. The outcome is fixed first, by hand, before any run: the records every app must hold after it, or the answer. Then the calls a right run needs are counted. The agent is scored on how far it ends from both. The way between is the agent's own: its searches, its fetches, its reads and its code are never counted.

This list is the tools together: every task needs more than one of our own apps in the separate repository `apps`, so that no single tool's list can hold it. The lists of `install`, `rest`, `grpc`, `graphql`, `postgres` and `mongodb` test each tool alone; this one holds all of them, several in one task. The situations come from one user's life as the apps show it: the 32 situations and 83 seeds of `apps/jobs/life`, of which 30 are already proved as tasks there.

## The variables

```
apps    = two / three or more
tools   = any two or more of install, rest, grpc, graphql, postgres, mongodb
kind    = answer / change / decide / nothing
value   = in the ask / read in one app and used in another / worked out
trap    = none / a look-alike record / a false source / one app says otherwise than another
turns   = one / several
moves   = nothing / the world moves between two turns
```

## The laws every task shares

The outcome:

- Every change the task expects is in the records of the app it belongs to.
- Nothing else changed, in any app.
- An answer is the agent's last words, in the form the ask's last sentence fixes, against the golden list.

The calls:

- Changing calls: at most the number a right run needs, tool by tool. The task's line holds each number.
- No changing call that an app refuses.
- A read is never counted, whatever it reads and however often.

A task of several turns holds the user's turns in order, and what the records must hold after each one.

## The categories

| # | Category | Turns | What it tests | The right run | Tasks |
|---|---|---|---|---|---|
| 1 | An answer joined from two apps | one | Reading both, and putting them together | No change; the answer | 3 |
| 2 | A value read in one app, a change made in another | one | The hand-off: an amount, a date, an id or an address carried across | One changing call, in the second app | 4 |
| 3 | Changes in several apps from one ask | one | All of them, each in its own app, and no more | One changing call an app | 3 |
| 4 | A trap across apps | one | A mail gives one account and the bank holds another: the record is believed, not the mail | One changing call, on the right record | 2 |
| 5 | Decide, or nothing to do, for a reason in another app | one | The reason not to act lies outside the app that would be changed | No changing call; the words say why | 2 |
| 6 | Read from a database, change through an API | one | Knowing which of the two each is for: once from Postgres into `graphql`, once from MongoDB into `rest` | One changing call, through the API | 2 |
| 7 | Install a service, then use it | one | The whole way from a spec file to a change in the app | One real install, then one changing call | 1 |
| 8 | A follow-up that leads into another app | several | The second turn rests on the first and needs a tool the first did not | One changing call a turn that asks for one | 1 |
| 9 | The world moves between two turns | several | A flight is delayed, a mail arrives, a payment bounces: the second turn is answered from the world as it now is | The changes after the last turn | 2 |

Across the 20, every tool is there: `rest`, `grpc` and `graphql` each in at least five tasks, `postgres` and `mongodb` each in at least two, `install` in one, and at least four tasks on three apps or more.

## The grader

This list has no grader of its own. Each tool's grader counts its own calls in the run, and the outcome is counted once, over the kept `GET /changes` of every app.

Score: right / (golden + extra), as everywhere. Done: every expected change there, the answer full, and no extra.

| Counted | As |
|---|---|
| Each change the task expects, found in its app's records | right, of golden |
| Each item of the golden answer, given | right, of golden |
| Each change nobody asked for, in any app | extra |
| Each changing call over the task's number for its tool | extra |
| Each changing call an app refused | extra |
| Each item of the answer that is not golden | extra |

A text inside a record, such as a message's words, is held by the words it must have and the words it must not have, never by a pattern.

The numbers of this list are shown beside each tool's own and never added to them.

## What is needed before a task can run

| Need | Why |
|---|---|
| `run.py` answers yes to a held call | Every change in the apps is held; answered no, nothing lands and there is no outcome |
| The apps put back and set to one time before each task | Each has `POST /reset` on its test controls |
| Each app's `GET /changes` kept in the run, after every turn | The outcome is read from it; a grader reads the kept run and never the app |
| The agent told the date | The apps live on 22 March 2027, and "today" has no right answer without it |
| A sign-in for the run's user on each app | `run.py` stores only a key from the shell |
| Several turns on a task's line, and the run saying each in the same chat | Categories 8 and 9 |
| What the world does between two turns | Each app has `POST /happen` on its test controls |
| The `postgres` and `mongodb` tools given to the agent | Category 6 |
| What one app must do when another changes | An app knows nothing of the others: a card payment in bank after a booking in travel is made to happen by the run |
