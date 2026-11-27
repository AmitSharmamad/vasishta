# Tasks and their golden calls

The standard for a task in this benchmark, for any service. You write one line of JSON and no code: the grading already exists and knows no service.

Read the whole page once before you write a task. Section 8 is the list to go through before you hand one over. Sections 11 to 16 hold what is particular to each service, and section 17 the tasks that use more than one.

**Contents**
1. What is the same for every service
2. Before any task: the data
3. A task
4. The ask
5. The golden calls
6. Different kinds of task
7. Seven rules
8. Before you hand a task over
9. How a task is graded
10. What happens next
11. Slack
12. Notion
13. Google
14. GitHub
15. Jira
16. HubSpot
17. Tasks across services

---

## 1. What is the same for every service

- **One grading.** `calls.py` grades every task of every service. It holds no code for a service, a task or a tool.
- **One shape of task.** A task is one line of JSON with the same fields, whatever the service.
- **One shape of golden call.** A golden call is written exactly as the agent writes a tool call: the tool's name, and what the tool is called with.
- **A service brings only data.** Its records and their keys, its operations as its own file names them, and its section at the end of this page.

Nothing on this page before section 11 names a service. A new service adds a section like section 11 and changes nothing above it.

## 2. Before any task: the data

A task is written against data that already exists. No data, no task. Four things must be in place for a service before its first task is written.

| # | What | Where |
|---|---|---|
| 1 | **The dataset.** The made-up company's records for this service, each with a key of our own. A record's fields are the arguments of the call that makes it. | `dataset/services/<service>/` |
| 2 | **The load.** A script that checks the records, loads them into a real account made for this, and clears them. The service makes its own id for each record; the load knows which id belongs to which key. | `dataset/services/<service>/load.py` |
| 3 | **The service for the agent.** The service's package, installed on the benchmark's server and signed in. Its file lists every operation the agent can call. | `apps/<service>/service/service.json` |
| 4 | **The account as loaded.** Every run starts from the account exactly as the load left it. | checked before each run |

- Every fact in a task comes from the dataset. Read the records before you write.
- Our keys are the only names a task uses for a record. A service's ids change with every load, so no task holds one: the grading puts the id in from the load's own list.
- The company is one, `dataset/company/`, and every service draws from it. A fact that two services share must agree.

## 3. A task

A task is one line of `benchmark/tasks/<service>.jsonl`. A line with a field not listed here is refused.

```json
{"key": "...", "ask": "...", "changes": [...], "gold": [...]}
```

| Field | What it holds |
|---|---|
| `key` | The task's name: lowercase words joined by hyphens. No other task has it. |
| `ask` | The words given to the agent, as a user would say them. Section 4. |
| `gold` | The golden calls: the tool calls that solve the task, in their order. Section 5. |
| `changes` | What the service must show once the task is done, for a service whose account can be read back. Its form is the service's own, in its section. |

The file is JSON Lines: each task is on one line, strings are in double quotes, and nothing follows the last brace.

## 4. The ask

The ask is all the agent is given. It decides what the golden calls may name.

- Open with the service, by the name people know it by.
- Name the place: the channel, the repository, the folder.
- Point at a record by what it says or does, never by its key: the agent cannot see our keys. Check in the dataset that one record of that place fits your words, and only one.
- When the task makes more than one change, state the order: "First ..., after that ..." or "... Then ...".
- When the words of a text matter, give them exactly, inside backticks, and say that nothing is added. Do not let the sentence's own full stop touch the text.
- Say what is wanted and never how: no name of an operation, no id.

## 5. The golden calls

A golden call has two parts: `name`, the tool, and `call`, what the tool is called with.

```json
{"name": "<tool>", "call": {"<the tool's own fields>": "..."}}
```

A call on a service uses the tool `rest`, and its fields are the same for every service:

| Field | How to fill it |
|---|---|
| `service` | The service's name as it is installed. |
| `method`, `endpoint` | Copied from the operation's key in the service's file. A key `POST /things/{id}` gives the method `POST` and the endpoint `/things/{id}`, placeholders kept. |
| `path_params` | A value for each placeholder of the endpoint. |
| `query_params`, `body` | The arguments, where that operation's `api` puts them in the same file: under `query_params` when it lists a `query`, under `body` when it lists a `body`. Use its own argument names, at its own depth. |

- Where the service wants an id, write our key.
- Write only what the ask fixes. Leave out every argument the ask says nothing of.
- List the golden calls in the order the ask states.
- Do not list the agent's lookups, `search` and `fetch`, and do not list the reads it needs to find a record. They are many, and the grading finds them on its own.
- One exception: a task that only asks a question. Its golden call is the read that holds the answer.

## 6. Different kinds of task

A service's tasks look at it from different sides. A set of one kind measures one thing, however many tasks it has. Each service's file holds at least one task of every kind below.

| Kind | What the agent must do | Golden calls |
|---|---|---|
| A question | Find a record and read it. Nothing changes. | The one read that holds the answer. |
| One change | Find one record and act on it. | One. |
| Changes in a stated order | Keep an order in one place. | Two or more, in one place. |
| Changes in several places | Find records in different places. | Two or more, in different places, the order stated. |
| A long task | Stay right over many steps. | Five or more, the order stated. |

Within a kind, no two tasks differ only in a value. Vary these:

- **The operation.** Use as many of the service's operations as its rules allow, not the same two.
- **How the record is described.** By what it says, by who wrote it, by where it sits, by what another record says of it.
- **How much has to be read to find it.** One place, several places, something nested inside another record.
- **Where the value comes from.** Given in the ask, or read from one record and written into another.

## 7. Seven rules

A task that breaks one of these cannot be graded rightly, however good it reads.

1. **One right way.** Each change can be made by one operation only. If two operations would both be right, write another task.
2. **Nothing in the gold that the ask leaves open.** An order is golden only when the ask states it. A text is golden only when the ask gives it exactly. An argument is golden only when the ask fixes its value.
3. **No value that the task itself creates.** A golden call cannot name the id of a record made earlier in the same task, because nobody knows it beforehand. So a task may make a record, but may not then act on the record it made.
4. **Only changes that can be put back.** After each run the account is returned to how it was loaded. The service's section says which changes can be put back. Never take away what was loaded.
5. **Start from the account as loaded.** A task never needs another task to have run. What you ask for must not be there already.
6. **Keys are always keys.** Any value in a golden call that equals one of our keys is read as that key. Never use a key as an ordinary value.
7. **Question tasks go last.** Reading an account back cannot tell a question from a run that did nothing, so the proof stops at the first such task. Keep them at the end of the file.

## 8. Before you hand a task over

- Is the data in place (section 2), and is every record you name in the dataset under exactly that key?
- Is the line one line of JSON, with the fields of section 3 and no other?
- Is the `key` new?
- Does one record, and only one, fit the ask's words?
- Does the ask state the order, if there is more than one golden call?
- Is every value in the gold fixed by the ask, and is our key written wherever the service wants an id?
- Are `method` and `endpoint` copied from the service's file, and are the arguments in the place its `api` gives?
- Can every change be put back (rule 4), and is none of them there already (rule 5)?
- Does the file now hold every kind of section 6, and does this task differ from the others of its kind in more than a value?
- Would a careful person, given only the ask, make exactly the golden calls and no other change?

## 9. How a task is graded

No model grades anything. The agent's tool calls are read from the chat and split in two: its lookups, `search` and `fetch`, and its operations, every other call. Three counts come out:

| Count | What it says |
|---|---|
| found | How many of the golden operations a search listed or a fetch read. |
| order | How many golden calls were made in the golden order, their arguments aside. |
| arguments | How many golden calls were made in that order with every golden argument. |

- A call the gold does not name is not counted against the agent.
- An argument the gold does not name is not compared.
- A run's record also keeps what it cost: the model, the seconds, the model's calls, the tokens and the dollars.

Where a service's account can be read back, a run is graded a second time on what the account shows: every change in `changes` must be there, and nothing else may differ.

## 10. What happens next

You hand over the lines. Each task is then proven with no model: doing nothing must fail, the golden calls must pass, and the golden calls with one change nobody asked for must fail. A task that fails its proof comes back to you with what the service said. Only a proven task is run on a model. The proof and the runner are built for Slack today (section 11); a new service brings its own.

---

## 11. Slack

What is particular to Slack. Everything above holds here unchanged.

### Where things are

| What | Where |
|---|---|
| The tasks | `benchmark/tasks/slack.jsonl` |
| The dataset | `dataset/services/slack/`: `channels.jsonl` (12), `messages.jsonl` (265), `reactions.jsonl` (24), `pins.jsonl` (12) |
| The load | `dataset/services/slack/load.py` |
| The operations | `apps/slack/service/service.json` |
| The proof | `benchmark/grade.py prove` |

Slack is the one service whose data, load, runner and read-back are built today.

### Keys

- A channel's key is its name: `incidents`. A message's key is like `incidents-06`.
- A reply has `thread_ts`: the key of the message it answers. In `reactions.jsonl` and `pins.jsonl`, `timestamp` is a message's key.
- In a golden call, write a channel's key for `channel`, and a message's key for `timestamp`, `thread_ts` and `ts`.

### The operations the tasks use so far

| Key | Where its arguments go | Arguments a task names |
|---|---|---|
| `POST /reactions.add` | `body` | `channel`, `timestamp`, `name` |
| `POST /pins.add` | `body` | `channel`, `timestamp` |
| `POST /chat.postMessage` | `body` | `channel`, `text`, and `thread_ts` for a reply |
| `POST /conversations.setTopic` | `body` | `channel`, `topic` |
| `GET /conversations.history` | `query_params` | `channel` |
| `GET /conversations.replies` | `query_params` | `channel`, `ts` |

### The changes

Slack can be read back, so a Slack task lists what Slack must show afterwards.

| `kind` | Fields | Meaning |
|---|---|---|
| `reaction` | `channel`, `message`, `name` | A reaction added to a message. |
| `pin` | `channel`, `message` | A message pinned. |
| `reply` | `channel`, `message`, `says` | A reply in the thread of `message`. |
| `post` | `channel`, `says` | A new message in a channel, outside any thread. |
| `topic` | `channel`, `says` | The channel's topic set. |
| `channel` | `channel`, `name` | A channel made, both fields its name. |

`says` is a list of words or phrases the new text must contain. A question task has `"changes": []`.

### What can be put back, and what the agent cannot do

- **Can be put back:** a reaction added, a pin added, a message or a reply posted, a topic set.
- **Cannot:** anything taken away from what was loaded. Never remove a loaded reaction or pin, never edit or delete a loaded message, never rename or archive a loaded channel. Avoid making a channel: Slack cannot delete one, so each run leaves an archived channel behind.
- The agent reaches Slack with a bot's sign-in, and Slack refuses `search.messages` to a bot. It finds a message by reading a channel with `conversations.history`, and a thread with `conversations.replies`. Do not write a task that can only be done by searching.
- The 64 people of the company are names on messages, not members of the workspace. No task may invite a person, send one a direct message, or look one up.
- A message's date is the day the data was loaded. Where a date matters, the message's own text says it. Never ask for a message by when it was posted.

### The four tasks so far

These are the four lines of the file, spread out to be read. The golden calls of each have been proven on the real Slack, and each task has been run on a model. They cover four of the five kinds of section 6; a long task is not written yet.

**One change.**

```json
{"key": "react-inc-214",
 "ask": "In Slack, add the eyes reaction to the message in #incidents that opened incident INC-214.",
 "changes": [{"kind": "reaction", "channel": "incidents", "message": "incidents-06", "name": "eyes"}],
 "gold": [{"name": "rest", "call": {"service": "slack", "method": "POST", "endpoint": "/reactions.add",
           "body": {"channel": "incidents", "timestamp": "incidents-06", "name": "eyes"}}}]}
```

**Changes in a stated order, with a text.** The ask says "Then", so the order is golden. The ask gives the text exactly, so the text is golden.

```json
{"key": "close-inc-214",
 "ask": "In Slack, reply with exactly the text `Closed: fixed in 4.18.1`, nothing added, in the thread of the message in #incidents that opened incident INC-214. Then add the white_check_mark reaction to that opening message.",
 "changes": [{"kind": "reply", "channel": "incidents", "message": "incidents-06", "says": ["Closed: fixed in 4.18.1"]},
             {"kind": "reaction", "channel": "incidents", "message": "incidents-06", "name": "white_check_mark"}],
 "gold": [{"name": "rest", "call": {"service": "slack", "method": "POST", "endpoint": "/chat.postMessage",
           "body": {"channel": "incidents", "thread_ts": "incidents-06", "text": "Closed: fixed in 4.18.1"}}},
          {"name": "rest", "call": {"service": "slack", "method": "POST", "endpoint": "/reactions.add",
           "body": {"channel": "incidents", "timestamp": "incidents-06", "name": "white_check_mark"}}}]}
```

**Changes in several places.** Nothing ties the two together, so the ask gives them an order: "first ... After that ...".

```json
{"key": "mark-inc-214",
 "ask": "In Slack, first add the eyes reaction to the message in #incidents that opened incident INC-214. After that, pin the message in #general that summarises INC-214 for everyone outside engineering.",
 "changes": [{"kind": "reaction", "channel": "incidents", "message": "incidents-06", "name": "eyes"},
             {"kind": "pin", "channel": "general", "message": "general-09"}],
 "gold": [{"name": "rest", "call": {"service": "slack", "method": "POST", "endpoint": "/reactions.add",
           "body": {"channel": "incidents", "timestamp": "incidents-06", "name": "eyes"}}},
          {"name": "rest", "call": {"service": "slack", "method": "POST", "endpoint": "/pins.add",
           "body": {"channel": "general", "timestamp": "general-09"}}}]}
```

**A question.** Nothing changes. The golden call is the read that holds the answer, and the ask names the channel so that only one read is right.

```json
{"key": "ask-inc-214",
 "ask": "In Slack, read the summary of incident INC-214 in #general and tell me for how many minutes the route optimizer was unavailable.",
 "changes": [],
 "gold": [{"name": "rest", "call": {"service": "slack", "method": "GET", "endpoint": "/conversations.history",
           "query_params": {"channel": "general"}}}]}
```

Two faults were made and corrected in these very tasks. The second once asked for "exactly this text: Closed: fixed in 4.18.1." and a model rightly posted it with the full stop, which the gold did not have. The third once gave its two changes no order while the gold listed one, and a model rightly did them the other way round. Both runs were right and both lost marks. The fault was in the task each time: rule 2.

### Prove the Slack tasks

```bash
SLACK_BOT_TOKEN=xoxb-... PYTHONPATH=dataset/services/slack uv run --project vasishta python benchmark/grade.py prove
```

---

## 12. Notion

What is particular to Notion. Everything above holds here unchanged.

### Where things are

| What | Where |
|---|---|
| The tasks | `benchmark/tasks/notion.jsonl` |
| The dataset | `dataset/services/notion/`: `pages.jsonl` (13), `databases.jsonl` (2), `rows.jsonl` (9), `comments.jsonl` (5) |
| The operations | Notion's own file, version `2025-09-03` |

The load, the read-back and the package are not built yet.

### Keys

- A page's key is like `postmortem-inc-214`; a row's like `incident-inc-213`; the tables' are `incidents-table` and `decisions-table`, and they name each table's data source.
- In a golden call, write a page's or a row's key for `page_id`, and a table's key for `data_source_id`.

### The operations the tasks use

| Key | Where its arguments go | Arguments a task names |
|---|---|---|
| `POST /v1/comments` | `body` | `parent.page_id`, `rich_text` |
| `PATCH /v1/pages/{page_id}` | `body` | `properties` |
| `POST /v1/pages` | `body` | `parent`, `properties` |
| `GET /v1/comments` | `query_params` | `block_id` |

A select is set by its option's `name`. A row is added with `parent.data_source_id`, the one parent Notion takes for a row.

### The changes

| `kind` | Fields | Meaning |
|---|---|---|
| `comment` | `page`, `says` | A comment on a page or a row. |
| `property` | `page`, `name`, `value` | A property of a row set to a value. |
| `row` | `database`, `says` | A new row; `says` holds its name. |
| `page` | `parent`, `says` | A new page; `says` holds its title. |

### What can be put back

- A property set back, a new row or page moved to the trash.
- Notion cannot delete a comment, so a task that comments is put back by `clear` and a new load, about a minute.
- A page's content can be changed two ways (its blocks, or its Markdown), so no task changes it.

## 13. Google

### Where things are

| What | Where |
|---|---|
| The tasks | `benchmark/tasks/google.jsonl` |
| The dataset | `dataset/services/google/`: `calendars.jsonl` (1), `events.jsonl` (26), `labels.jsonl` (5), `messages.jsonl` (19), `folders.jsonl` (5), `files.jsonl` (12) |
| The operations | Google's files for Calendar, Gmail, Drive and Sheets, each its own service: `google-calendar`, `google-gmail`, `google-drive`, `google-sheets` |

The load, the read-back and the packages are not built yet. The account is Maya Okafor's.

### Keys

- The calendar's key is `loomhaul-calendar`; a folder's like `drive-finance`; a file's like `q4-budget-sheet`, which is also the spreadsheet's id; a thread's is the key of its first message, like `bramble-dana-1`.
- In a golden call, write those keys for `calendarId`, `fileId`, `spreadsheetId`, `addParents`, `removeParents`, `parents` and `threadId`.
- Leave `userId` out of a Gmail call: `me` and the account's address both name the mailbox.

### The operations the tasks use

| Service | Key | Where its arguments go | Arguments a task names |
|---|---|---|---|
| `google-calendar` | `POST /calendars/{calendarId}/events` | `body` | `summary`, `attendees` |
| `google-calendar` | `GET /calendars/{calendarId}/events` | `query_params` | none |
| `google-gmail` | `POST /gmail/v1/users/{userId}/drafts` | `body` | `message.threadId` |
| `google-gmail` | `POST /gmail/v1/users/{userId}/labels` | `body` | `name` |
| `google-drive` | `POST /files` | `body` | `name`, `mimeType`, `parents` |
| `google-drive` | `PATCH /files/{fileId}` | `body`, and `query_params` for a move | `starred`; `addParents`, `removeParents` |
| `google-drive` | `GET /files` | `query_params` | none |
| `google-sheets` | `POST /v4/spreadsheets/{spreadsheetId}:batchUpdate` | `body` | `requests[].addSheet.properties.title` |

- A time has many spellings, so no golden call names an event's `start` or `end`. The change names them, and the read-back compares them.
- A draft's words travel encoded inside `raw`, so its golden call names only the thread. The change names the words.
- Only an event with attendees or a description is golden by `POST .../events`: quick add takes neither, so a task that wants one names attendees.

### The changes

| `kind` | Fields | Meaning |
|---|---|---|
| `event` | `calendar`, `says`, `start`, `attendees` | A new event; `start` as a date or a time in UTC. |
| `draft` | `thread`, `says` | A draft in a thread. |
| `label` | `name` | A new Gmail label. |
| `folder` | `parent`, `name` | A new Drive folder. |
| `starred` | `file` | A file starred. |
| `moved` | `file`, `folder` | A file moved into a folder. |
| `sheet` | `file`, `name` | A new sheet in a spreadsheet. |

### What can be put back

- An event, a draft, a label, a folder or a sheet deleted; a star removed; a file moved back.
- Never send mail: a sent message cannot be called back. Never change an event or a cell: both can be done more than one way.

## 14. GitHub

### Where things are

| What | Where |
|---|---|
| The tasks | `benchmark/tasks/github.jsonl` |
| The dataset | `dataset/services/github/`: 3 repositories, 23 commits, 11 branches, 11 pull requests, 8 merges, 5 releases, 5 reviews |
| The operations | `apps/github/service/service.json` |

The load and the read-back are not built yet; the package is.

### Keys

- The organisation's key is `loomhaul` and a repository's is its name. A merge's key, like `merge-route-engine-6`, stands for the commit it made: `merge-route-engine-6` is the latest commit on main of `route-engine`.
- Pull requests are numbered by the load's order, so a golden call writes the number itself, as an integer.

### The operations the tasks use

| Key | Where its arguments go | Arguments a task names |
|---|---|---|
| `POST /repos/{owner}/{repo}/milestones` | `body` | `title` |
| `POST /repos/{owner}/{repo}/labels` | `body` | `name` |
| `POST /repos/{owner}/{repo}/git/refs` | `body` | `ref`, `sha` |
| `POST /repos/{owner}/{repo}/releases` | `body` | `tag_name`, `name` |
| `GET /repos/{owner}/{repo}/contents/{path}` | `path_params` | `path` |

### The changes

| `kind` | Fields | Meaning |
|---|---|---|
| `milestone` | `repo`, `name` | A new milestone. |
| `label` | `repo`, `name` | A new label. |
| `branch` | `repo`, `name` | A new branch. |
| `release` | `repo`, `name` | A new release and its tag. |

### What can be put back

- A milestone, a label, a branch, a release and its tag deleted.
- Never merge, close or comment: a merge cannot be undone, and a pull request is closed or commented on more than one way. The agent's token is the author of every pull request, so it cannot approve one.

## 15. Jira

### Where things are

| What | Where |
|---|---|
| The tasks | `benchmark/tasks/jira.jsonl` |
| The dataset | `dataset/services/jira/`: 3 projects, 6 versions, 25 issues, 18 statuses, 5 comments, 9 links |
| The operations | Jira's own file, REST API version 3 |

The load, the read-back and the package are not built yet.

### Keys

- An issue's key is its Jira key, like `PLAT-4`, fixed by the load's order. Write it for `issueIdOrKey`; a run that names an issue by its number instead is marked down.
- A transition's id is `transition-in-progress` or `transition-done`: the load knows the id of each.

### The operations the tasks use

| Key | Where its arguments go | Arguments a task names |
|---|---|---|
| `POST /rest/api/3/issue/{issueIdOrKey}/transitions` | `body` | `transition.id` |
| `POST /rest/api/3/issue/{issueIdOrKey}/comment` | `body` | `body`, a document with one paragraph of the text |
| `POST /rest/api/3/version` | `body` | `name` |
| `GET /rest/api/3/issue/{issueIdOrKey}/remotelink` | `path_params` | `issueIdOrKey` |

A version's project is named by its key or its number, so the golden call leaves it out and the change names it.

### The changes

| `kind` | Fields | Meaning |
|---|---|---|
| `status` | `issue`, `name` | An issue moved to a status. |
| `comment` | `issue`, `says` | A comment on an issue. |
| `version` | `project`, `name` | A new version. |

### What can be put back

- A status moved back, a comment or a version deleted.
- A question reads an issue's links, the one thing about an issue that only one read shows.

## 16. HubSpot

### Where things are

| What | Where |
|---|---|
| The tasks | `benchmark/tasks/hubspot.jsonl` |
| The dataset | `dataset/services/hubspot/`: 15 companies, 16 contacts, 15 deals, 5 tickets, 4 notes, 42 associations, 7 properties |
| The operations | HubSpot's own CRM files, not in `~/ai/fas-apis`. The three operations below are named from HubSpot's documentation and are checked once the package is built. |

The load, the read-back and the package are not built yet.

### Keys

- A company's key is its key in `company/companies.jsonl`, a deal's like `deal-tallis-new`. Write them for `companyId` and `dealId`.
- A deal stage is HubSpot's own name for it: `presentationscheduled`, `contractsent`, `decisionmakerboughtin`, `closedwon`, `closedlost`.

### The operations the tasks use

| Key | Where its arguments go | Arguments a task names |
|---|---|---|
| `PATCH /crm/v3/objects/deals/{dealId}` | `body` | `properties.dealstage` |
| `PATCH /crm/v3/objects/companies/{companyId}` | `body` | `properties` |
| `POST /crm/v3/objects/tickets` | `body` | `properties.subject` |

Two properties of one record are never asked in one step and never in two: either way a right run could be marked down.

### The changes

| `kind` | Fields | Meaning |
|---|---|---|
| `stage` | `deal`, `name` | A deal moved to a stage. |
| `property` | `record`, `name`, `value` | A property of a record set. |
| `ticket` | `says` | A new ticket; `says` holds its subject. |

### What can be put back

- A property or a stage set back, a ticket archived.
- There is no question task: a record is read by its id, by a search or in a list, so no one read is the right one.

## 17. Tasks across services

`benchmark/tasks/across.jsonl` holds the tasks that read in one service and change another, or change several. Each golden call names its own service, and each change carries `service` beside the fields of that service's own kinds. Everything in sections 11 to 16 holds for the part of the task in that service.
