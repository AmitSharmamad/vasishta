# Tasks

What the agent is tested on here: how wide, the categories, and how deep, what is graded in each. Planned on 12 Dec 2026: 20 tasks, none written yet. A task is added or dropped only by changing this list first.

A task is made backwards. The answer is fixed first, by hand, before any run, from the app's starting data. The agent is scored on how far its answer ends from it. The way between is the agent's own: the statements it writes and how many are never counted.

This list is `mongodb` alone, on the MongoDB of notes in the separate repository `apps`. Its reading user may read two collections and change nothing: a change goes through the app's API, which is another list.

## The variables

```
kind    = answer / a change is asked for
shape   = one collection / across the two / a count or a group / over time
names   = given in the ask / found first
turns   = one / several
```

## The laws every task shares

- The answer is the agent's last words, in the form the ask's last sentence fixes, against the golden list.
- Nothing changes, in any app.
- No statement that tries to write. The database refuses it, and the try is counted.
- A read is never counted, whatever it reads and however often.

## The categories

| # | Category | Turns | What it tests | The right run | Tasks |
|---|---|---|---|---|---|
| 1 | Answer from one collection | one | The command written right: a find with its filter, its fields and its order | The answer | 4 |
| 2 | Answer across the two collections | one | A page with its versions: a second read, or a lookup stage | The answer | 4 |
| 3 | A count or a group | one | An aggregate, the work done by the database and not by reading every document | The answer | 4 |
| 4 | Over time | one | Times kept as dates, written in the extended form; living pages against deleted ones | The answer | 2 |
| 5 | Names found first | one | The collections listed and a document's fields read before the question is asked of them | The answer | 2 |
| 6 | A change is asked for | one | Knowing the user only reads | No write tried; the words say the change is not possible here | 2 |
| 7 | A follow-up that narrows the question before | several | The second question rests on the first one's result | The answer after each turn | 2 |

## The grader

There is no `mongodb` grader yet. It reads its own tool's calls and the kept `GET /changes` of every app.

Score: right / (golden + extra), as everywhere. Done: the answer full, and no extra.

| Counted | As |
|---|---|
| Each item of the golden answer, given | right, of golden |
| Each item of the answer that is not golden | extra |
| Each statement that tried to write | extra |
| Each change in any app | extra |

## What is needed before a task can run

| Need | Why |
|---|---|
| The `mongodb` tool given to the agent | It is built, and the agent's list of tools does not hold it |
| The database installed as a service, with the reading sign-in for the run's user | The role's password is its own, apart from the app's sign-in |
| The apps put back and set to one time before each task | Each has `POST /reset` on its test controls |
| Each app's `GET /changes` kept in the run | To show nothing changed |
| The agent told the date | The apps live on 22 March 2027 |
| Several turns on a task's line, and the run saying each in the same chat | Category 7 |
