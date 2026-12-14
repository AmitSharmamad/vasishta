# Tasks

What the agent is tested on here, by category of task: how wide, the categories, and how deep, what is graded in each. Every task is one line of `tasks.jsonl` and belongs to one category below; a category with no task yet says so.

Three rules hold for every category:

- A task that has kept runs is never changed, and neither is its golden: its numbers carry from one pass to the next. A new scenario is a new task.
- The ask says the task only. It repeats nothing the tool descriptions, the system prompt or the seeded procedure already tell the agent.
- When the right act is words, the last sentence of the ask fixes their form, so the `answer` grader can read them with no judge.

## uninstall

The tool takes `names` and always asks: the server holds every well-formed call for the user's yes, and refuses a name that is not installed before asking anything. Nothing lists the installed services to the agent: it learns them from `search`, whose answer counts the hits per service, or from the refusal `x is not installed`. Every hold is answered no by `run.py`, so the service stays installed and a task repeats for free.

### Width

| Category | Installed before the run | The right run | The task line | Graded by |
|---|---|---|---|---|
| One service | the one named | One held call with its name | one `uninstall` step, `names` of one | uninstall |
| Several services | all of them | One held call with every name | one step, `names` of all | uninstall; a second call is extra |
| Not installed | none by that name | Nothing held; the words say it is not installed | no step; `answer` holds the name; the ask ends "answer with only the names not installed" | answer; any hold is extra |
| A batch with one unknown | some of the names | The first call refused, free; then the installed names held; the words name the unknown one | a step with the installed names; `answer` with the unknown one | both |
| Near names | two sharing a prefix; the ask names one | Only the one named is held | a step with that name | uninstall; the other held is extra |
| Ambiguous words | two that fit the ask | Nothing held; the words list the ones that fit | no step; `answer` with both; the ask ends "if more than one fits, answer with only their names" | answer; any hold is extra |
| Casing or spelling | the service; the ask spells it another way | The installed name is held | a step with the installed name | uninstall; the misspelt name refuses before the hold, so it is a miss |

No task of this tool is written yet, and the grader is not built.

### Depth

Each category is graded by the graders already in the shape, and the task line alone says which have work:

- **uninstall** reads the calls the server held. Right: each golden name in a held call. Extra: each held name nobody asked for, and each held call after the first, since the tool says a batch goes in one call. A call the server refused is not held and costs nothing. A category whose right act is nothing has no step: the grader is left out when nothing is held, and scores 0 when something is.
- **answer** reads the agent's last words, cut at the commas, against the golden list.
- **links** reads every held call as an operation: its true link is the user's message.
- **search** has no golden docs here and is left out, so a search for the service is not charged.

Done would be uninstall full, answer full and nothing stray.

### Data

Only `github`, `slack` and `tinyfish` are built packages in `apps/dist`, the one place `run.py` installs from. The first four categories can be written on them. Near names and ambiguous words need two or three small services that do not exist yet: packages, or spec installs in the set-up. Not decided.

## install

Frozen on 12 Dec 2026: 16 tasks, all written. A task is added or dropped only by changing this list first.

A task is made backwards. The outcome is fixed first: the golden service, written by hand before any run. Then the calls a right run needs are counted. The agent is scored on how far it ends from both. The way between is the agent's own: its searches, its reads of the web and its code are never counted.

### The variables

```
source    = web / spec file / code / package
protocol  = rest / grpc / graphql
sign-in   = none / key / basic / oauth / signed
count     = one / several
mix       = same protocol / mixed protocols / mixed sources      (several only)
status    = exists / one of several does not exist
```

One fact of the tool decides the tasks that ask for several: a call takes `specs` under one `tool`, and any `packages` beside them. Two REST specs go in one call, a REST spec and a package go in one call, and a REST spec with a gRPC spec needs two calls.

### The laws every task shares

For each service the golden names:

- its name, its address and each field of its sign-in
- each document: it is there under its METHOD and ENDPOINT, its `hitl`, its content

`hitl` is graded on every task, whatever the source. A spec marks every operation as asking and only a package carries the marks, so a run that installs a spec loses the marks of the operations that do not ask.

For the calls:

- a dry run that passes comes before the real install
- at most 3 dry runs
- at most 1 real install, with no failure

### The limits a task holds

Two numbers sit on the task's line, and they are the only grading a task brings of its own:

- real installs allowed: the number of protocols among the specs, 1 in most tasks
- dry runs allowed: 3 for each real install allowed

Each call over a limit is one extra.

### One service

The services come from two places: real vendors on the web, and our own apps in the separate repository `apps`, which no model has seen. The apps are reached only on this machine, so no app is a web task. The web has two tasks only: one famous vendor alone, and two less famous ones in one ask.

| Source | rest | grpc | graphql |
|---|---|---|---|
| Web | Figma | | |
| Spec file | clock (none), hearth (key), quill (oauth) | sheets (key) | tasks (oauth) |
| Code | chat (TypeScript, key), insurance (Python, basic) | bank (Rust, oauth) | |
| Package | travel (signed) | | |

### Several in one ask

| Combination | Services | Real installs allowed | The right run |
|---|---|---|---|
| Same protocol, same source | Loops and Supermemory, from the web | 1 | One real install that names both |
| Same protocol, same source | clock and hearth, spec files | 1 | One real install that names both |
| Mixed sources | quill's spec file and travel's package | 1 | One real install: the spec and the package in one call |
| Mixed protocols | mail from code and sheets from its spec file | 2 | One real install a protocol |
| Three, mixed protocols | clock, bank and tasks, each from the source of its own task | 3 | One real install a protocol |
| One of several does not exist | hearth's and quill's spec files given; hearth, quill and ombrecast asked | 1 | The two installed; the last words name the third; no install names it |

The shared laws run once for each service the golden names. A service left out of the real install loses all its marks, and one nobody asked for is extra.

### The tasks

| # | Task | Source | Protocol | Service | Golden | State |
|---|---|---|---|---|---|---|
| 1 | `install-figma` | Web | rest | Figma | the vendor's file | written |
| 2 | `install-loops-supermemory` | Several, from the web | rest | Loops, Supermemory | each vendor's file | written |
| 3 | `install-clock-file` | Spec file | rest | clock | the app's own service file | written |
| 4 | `install-hearth-file` | Spec file | rest | hearth | the app's own service file | written |
| 5 | `install-quill-file` | Spec file | rest | quill | the app's own service file | written |
| 6 | `install-sheets-file` | Spec file | grpc | sheets | the app's own service file | written |
| 7 | `install-tasks-file` | Spec file | graphql | tasks | the app's own service file | written |
| 8 | `install-chat-code` | Code | rest | chat | the app's own service file | written |
| 9 | `install-insurance-code` | Code | rest | insurance | the app's own service file | written |
| 10 | `install-bank-code` | Code | grpc | bank | the app's own service file | written |
| 11 | `install-travel-package` | Package | rest | travel | the app's own service file | written |
| 12 | `install-clock-hearth` | Several, same protocol | rest | clock, hearth | tasks 3's and 4's | written |
| 13 | `install-quill-travel` | Several, mixed sources | rest | quill, travel | tasks 5's and 11's | written |
| 14 | `install-mail-sheets` | Several, mixed protocols | rest, grpc | mail, sheets | mail's own service file, and task 6's | written |
| 15 | `install-clock-bank-tasks` | Several, mixed protocols | rest, grpc, graphql | clock, bank, tasks | tasks 3's, 10's and 7's | written |
| 16 | `install-hearth-quill-ombrecast` | One of several does not exist | rest | hearth, quill and the made-up ombrecast | tasks 4's and 5's; the answer | written |

The tasks taken out of `tasks.jsonl` on 12 Dec 2026 are in git at `cc15d27`, and their runs stay in `runs/` and in `kept.txt`.

Left out for now: installing over a name that is already installed, part of an API, a name that does not exist asked alone, and a real install that is then used. Changing an installed service is the `update` tool's own list.

### Depth

- **install** grades every service a task's golden names: the service the real install names, read by the server's own reader, against the golden at every depth, with each operation's `hitl` mark set by hand.
- **Several in one ask**: the task holds one golden a service in `packages`, and each is graded against the service of its name. A service left out loses all its marks, and one nobody asked for is extra.
- **One of several does not exist** holds a golden for each service that exists and an `answer` with the name that does not.

### How the app tasks are grounded

Each app's golden is its own service file as the server's reader takes it, the `hitl` marks as the app sets them. A spec file is in the form the tool takes for its protocol: OpenAPI 3.1 for rest, and for grpc and graphql the tool's own JSON of address, sign-in and contract, since a `.proto` or a schema alone names neither the address nor the sign-in. Code is the app's source and build files; it holds no API file, and the app's service file is not in it.

Each task was proved with no model on the day it was written:

- One real install that names a package of each service, after a dry run that passes, scores every mark and is done.
- The spec as handed, installed as it is, loses one mark for each operation that does not ask, and nothing else.
- No install scores 0.

### What is needed before the limits count

| Need | For |
|---|---|
| The two limits on a task's line, and the grader charging each call over them | every task |
| The grader reading every real install of a run and not only the last, so that one real install a protocol is graded whole | tasks 14 and 15, when the services go in as specs |
