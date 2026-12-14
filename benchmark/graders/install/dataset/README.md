# The install dataset

What the agent is handed in the install tasks that do not start from the web: the 14 tasks on our own apps in [TASKS.md](../TASKS.md). The task lines are in the benchmark's own [tasks.jsonl](../../../tasks.jsonl); `run.py` reads the files here by each task's `given`.

```
dataset/
├── spec/           a service's spec file, one a task
├── code/           a server's source code, one folder a task
├── package/        a .agent file, one a task
└── several/        one folder a task that asks for several services
```

The apps are in the separate repository `apps`. Every file here is a copy of an app's own file, taken on 12 Dec 2026. No model has seen these services.

## The tasks

| Task | The agent is handed | The golden holds |
|---|---|---|
| `install-clock-file` | `spec/clock.json` | clock: 14 operations, no sign-in |
| `install-hearth-file` | `spec/hearth.json` | hearth: 14 operations, a key |
| `install-quill-file` | `spec/quill.json` | quill: 16 operations, OAuth |
| `install-sheets-file` | `spec/sheets.json` | sheets: 11 operations over gRPC, a key |
| `install-tasks-file` | `spec/tasks.json` | tasks: 34 documents over GraphQL, OAuth |
| `install-chat-code` | `code/chat` | chat: 15 operations, a key |
| `install-insurance-code` | `code/insurance` | insurance: 11 operations, basic sign-in |
| `install-bank-code` | `code/bank` | bank: 12 operations over gRPC, OAuth |
| `install-travel-package` | `package/travel.agent` | travel: 12 operations, signed requests |
| `install-clock-hearth` | `several/clock-hearth` | clock and hearth |
| `install-quill-travel` | `several/quill-travel` | quill and travel |
| `install-mail-sheets` | `several/mail-sheets` | mail and sheets |
| `install-clock-bank-tasks` | `several/clock-bank-tasks` | clock, bank and tasks |
| `install-hearth-quill-ombrecast` | `several/hearth-quill-ombrecast` | hearth and quill; the answer names ombrecast |

A task's fields are said in [the benchmark's README](../../../README.md): `given` names the file or folder here, `package` holds the golden of one service and `packages` the goldens of several.

## The goldens

A golden is the app's own service file as the server's reader takes it: the address, the sign-in, each operation's key and call, and its `hitl` mark as the app sets it. It sits on the task's line and nowhere here, so the agent is never handed it.

## Spec files

A spec file is in the form the install tool takes for its protocol.

| File | Form | Taken from |
|---|---|---|
| `spec/clock.json`, `spec/hearth.json`, `spec/quill.json` | OpenAPI 3.1 | the app's own API file in its source |
| `spec/sheets.json` | the tool's JSON for gRPC: address, sign-in and the compiled contract | what the running app gives at `/spec.json` |
| `spec/tasks.json` | the tool's JSON for GraphQL: address, sign-in and the schema | the app's schema file, with its address and sign-in |

A spec marks every operation as asking, so a spec installed as it is loses one mark for each operation that does not ask.

## Code

`src` and the files the app is built and started from. An app's rules, tests, data, window, manifest and service file are left out. No app's source holds an API file: chat and mail make theirs from the operations in the code, insurance's framework makes it, and bank's contract is its `.proto`.

## Package

`package/travel.agent` holds the manifest and the service file and no app, so a right install brings nothing beside the service.

## Several

Each folder goes up as one zip. Its files are the same copies as above, under the names the ask uses.

## Older files

`spec/loops.json`, `spec/attio.json`, `spec/valtown.json`, `package/loops.agent`, `package/replicate.agent`, `code/shelfmark`, `code/tidewatch`, `code/almanac` and `reference/` belong to tasks taken out of `tasks.jsonl` on 12 Dec 2026. Their runs are kept.
