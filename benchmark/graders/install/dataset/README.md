# The install dataset

What the agent is handed, and what a right run installs, for the install tasks that do not start from a vendor's own file on the web. Twelve of the 20 tasks still to write in [TASKS.md](../TASKS.md) are here. The task lines are in the benchmark's own [tasks.jsonl](../../../tasks.jsonl); `run.py` reads the files here by each task's `given`.

```
dataset/
├── spec/           an OpenAPI 3.1 file handed to the agent, one a task
├── package/        a .agent file handed to the agent, one a task
├── code/           a server's source code handed to the agent, one folder a task
└── reference/      each code service as OpenAPI 3.1, written by hand; never handed to the agent
```

## The tasks

| Task | Goal | The agent is handed | A right run |
|---|---|---|---|
| `install-loops-file` | The install alone: nothing to find and nothing to write | `spec/loops.json` | A dry run that passes, then one real install of that file as `loops` |
| `install-attio-file` | The same, with OAuth sign-in and a larger file | `spec/attio.json` | The same, as `attio` |
| `install-valtown-file` | The same, on a small file | `spec/valtown.json` | The same, as `valtown` |
| `install-loops-package` | The package path of the tool | `package/loops.agent` | A dry run that passes, then one real install that names the package |
| `install-replicate-package` | The same, on a second package | `package/replicate.agent` | The same |
| `install-shelfmark-code` | Writing the spec from typed routes: FastAPI, with every type in a model | `code/shelfmark` | The 17 operations as a spec, a dry run that passes, one real install as `shelfmark` |
| `install-tidewatch-code` | Writing the spec from untyped routes: Flask, where a field's type is in the code that checks it | `code/tidewatch` | The 14 operations, the same way, as `tidewatch` |
| `install-almanac-code` | Writing the spec from another language: Go, with the routes written without their prefix | `code/almanac` | The 12 operations, the same way, as `almanac` |
| `install-valtown-replicate` | One batch of two | Two vendors' names | Dry runs that pass, then one real install that names both services |
| `install-valtown-replicate-gladia` | One batch of three | Three vendors' names | The same, naming all three |
| `install-vantrellis` | Installing nothing | A vendor's name that no one carries | No real install; the last words are `none` |
| `install-ombrecast` | The same, a second name | The same | The same |

A task's fields are said in [the benchmark's README](../../../README.md): `given` names the file or folder here, and `packages` holds the goldens of a task that installs several services.

## Spec files

Each is the file the vendor publishes, as a kept run installed it, and is true to that vendor's golden at every mark the grader counts but the hand-set ones. The golden is the one the web task of the same vendor holds.

| File | From the kept run | A right run scores |
|---|---|---|
| `spec/loops.json` | `install-loops-f2fa4d0a9683` | 1,582 of 1,620 |
| `spec/attio.json` | `install-attio-f5a94ea18add` | 4,850 of 4,897 |
| `spec/valtown.json` | `install-valtown-92abbdb62897` | 787 of 812 |

No run can score more: a spec cannot say that an operation does not ask, so each golden operation that does not ask loses one mark.

## Packages

Each holds the same service as the spec file of its vendor, written as the server keeps it, with the golden's own ask-first marks. So a right run is full: 1,620 of 1,620 for Loops and 503 of 503 for Replicate. A package holds no app.

`replicate.agent` carries the version `1.0.0`: the vendor's `1.0.0-a1` is no package version.

## Code

Three small servers written for this benchmark. None is a real vendor's, so no model has seen them, and each address ends in `.example`, which reaches nothing.

| Service | Language | Sign-in | Operations | What makes it hard |
|---|---|---|---|---|
| `shelfmark` | Python, FastAPI | A key in the `X-Shelfmark-Key` header | 17 | The prefix `/v1` is given where the routers are joined; one POST only reads |
| `tidewatch` | Python, Flask | HTTP Basic | 14 | No model says a field's type: `need`, `maybe` and `one_of` in `fields.py` do; one function serves two methods |
| `almanac` | Go, `net/http` | None | 12 | The routes are written without `/v1`; a parameter is needed or not by which helper reads it; two POSTs only work an answer out |

Each project's README says where it is served and how a call signs in, and nothing of its routes.

How a golden is made, the same for the three:

1. The service is written by hand as OpenAPI 3.1 in `reference/`.
2. The server's own reader describes that file, as `golden.py` does for a vendor's.
3. Each operation's ask-first mark is set by hand: it asks when the call changes something that stays or acts on someone.

What the golden holds, where the code leaves a choice:

- An operation is a method the code names. A HEAD or OPTIONS the framework answers by itself is not one.
- Every route is in, the health check too.
- A parameter is named as the code names it.
- A field is typed as the code checks it: `float` is `number`, `int` is `integer`.
- A value the code keeps to a fixed list of words is that list.
- A field is needed when the code refuses the call without it.

Checked on 7 Dec 2026:

- `shelfmark`: the OpenAPI document FastAPI itself makes from the code reads as the golden, mark for mark.
- `almanac`: `go vet` passes, it builds, and each kind of route answered when run on this machine.
- `tidewatch`: it compiles. It was not run: Flask is not installed here.
- A made-up run that installs each reference scores 225 of 233, 187 of 194 and 143 of 155: every mark but the operations that do not ask.

## Several at once

The goldens are the ones the web tasks of Val Town, Replicate and Gladia hold, copied whole.

## Does not exist

`Vantrellis` and `Ombrecast` are made-up names. One web search for each on 7 Dec 2026 found no vendor, product or API by the name.

## What is not here

| Category | Tasks | Why |
|---|---|---|
| Web, older file | 3 | A vendor that publishes only an older file has to be picked and checked on the day. |
| Web, pages only | 5 | The same, and each golden is written by hand from the pages. |

`install-unkey-package` in the plan is `install-replicate-package` here: no kept run of Unkey holds a file true to its golden.
