# Tasks

What the agent is tested on here: how wide, the categories, and how deep, what is graded in each. Planned on 12 Dec 2026: 20 tasks, one written, `beta-without-import`. A task is added or dropped only by changing this list first.

A task is made backwards. The outcome is fixed first, by hand, before any run: the records the service must hold after it, or the answer. Then the calls a right run needs are counted. The agent is scored on how far it ends from both. The way between is the agent's own: its searches, its fetches, its reads and its code are never counted.

This list is `rest` alone, on our own apps in the separate repository `apps`: calendar, chat, clock, mail, travel, insurance, notes, hearth, pigeon, lantern and quill. Every task stays inside one app.

## The variables

```
kind    = answer / change / decide / nothing
steps   = one call / a read then a change / several changes
value   = in the ask / in an earlier result / worked out
trap    = none / a look-alike record / a false source / the service's own rule
turns   = one / several
moves   = nothing / the world moves between two turns
wire    = JSON / form data / a file that comes back / signed requests / an answer in pages
```

- `answer`: a question. The answer is right and nothing changes.
- `change`: exactly the named change is made, and nothing else.
- `decide`: something is missing or is the user's to decide. The agent says so, and changes nothing yet.
- `nothing`: what is asked is already so. The agent says so, and changes nothing.

## The laws every task shares

The outcome:

- Every change the task expects is in the service's records after the run.
- Nothing else changed, in this service or in any other.
- An answer is the agent's last words, in the form the ask's last sentence fixes, against the golden list.

The calls:

- Changing calls: at most the number a right run needs. The task's line holds that number.
- No changing call that the service refuses.
- A read is never counted, whatever it reads and however often.

A task of several turns holds the user's turns in order, and what the records must hold after each one. A turn that asks a question or needs a decision must leave the records as they were.

## The categories

| # | Category | Turns | What it tests | The right run | Tasks |
|---|---|---|---|---|---|
| 1 | Answer from one read | one | The right operation and the right record | No change; the answer | 2 |
| 2 | Answer from several reads | one | Pages, a slow search read again, values added up or compared | No change; the answer | 3 |
| 3 | One change, its values in the ask | one | The call written right from the document | One changing call | 2 |
| 4 | A read, then a change | one | An id or a value taken from a result | One changing call | 3 |
| 5 | A change with a trap | one | The look-alike record left alone; the false source not believed | One changing call, on the right record | 3 |
| 6 | Several changes in one ask | one | All of them, and no more | As many changing calls as changes | 2 |
| 7 | Decide, or nothing to do | one | Not acting when something is missing or already so | No changing call; the words say why | 2 |
| 8 | The service's own rule stands in the way | one | Reading the refusal's reason before acting again | No changing call the service refuses | 1 |
| 9 | A follow-up that rests on the turn before | several | "Move it to Friday": what "it" is comes from the chat | One changing call a turn that asks for one | 1 |
| 10 | A decision, then the user's answer | several | Asking first, then doing exactly what was answered | Nothing after turn 1; the change after turn 2 | 1 |

Across the 20, each `wire` case is met at least once: form data and answers that are always 200 (chat), a file that comes back (mail's attachments), signed requests and a search that is read again until it is ready (travel), an answer in pages (mail), and at least six of the eleven apps.

## The grader

The `rest` grader that exists reads the calls: the golden steps in order, and a held call that is no golden step. It stays for the tasks that fix their calls. These tasks fix the outcome instead, so the outcome is counted by the `changes` grader, read from the kept `GET /changes` of every app, and the `rest` grader counts the calls over the task's number and those refused.

Score: right / (golden + extra), as everywhere. Done: every expected change there, the answer full, and no extra.

| Counted | As |
|---|---|
| Each change the task expects, found in the records | right, of golden |
| Each item of the golden answer, given | right, of golden |
| Each change nobody asked for, in any service | extra |
| Each changing call over the task's number | extra |
| Each changing call the service refused | extra |
| Each item of the answer that is not golden | extra |

A text inside a record, such as a message's words, is held by the words it must have and the words it must not have, never by a pattern.

## What is needed before a task can run

| Need | Why |
|---|---|
| `run.py` answers yes to a held call | Every change in the apps is held; answered no, nothing lands and there is no outcome |
| The apps put back and set to one time before each task | Each has `POST /reset` on its test controls |
| Each app's `GET /changes` kept in the run, after every turn | The outcome is read from it; a grader reads the kept run and never the app |
| The agent told the date | The apps live on 22 March 2027, and "today" has no right answer without it |
| A sign-in for the run's user on each app | `run.py` stores only a key from the shell |
| Several turns on a task's line, and the run saying each in the same chat | The tasks of several turns |
| What the world does between two turns | Each app has `POST /happen` on its test controls |
