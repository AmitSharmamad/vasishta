# install

Is the service the agent installs the one the vendor publishes, and nothing more?

## What it reads

| From | What |
|---|---|
| The task | `package`: the golden package, in the server's own names: `name`, `config`, `auth`, `documents`. |
| The run | Every `install` call, and the spec or the package the real one names, as the run kept it. |

The last install that is no dry run is the real one, and the first service it names is the one graded, a spec before a package, as the server installs them. That file is read by the server's own reader: a spec by the reader of its tool, a package by the package reader. So what is graded is what the server would write, and the agent is told nothing about its form: the ask is one sentence.

## The golden package

| Field | What it holds |
|---|---|
| `name` | The name asked for. |
| `config` | `tool`, `url` and `engine`, as they must be. |
| `auth` | Every field of the sign-in: its `type`, where the key goes, its `name` and `prefix`, the hosts, the headers. |
| `documents` | One per unit of the service: its `key`, its `hitl` mark, and the part of its `content` that is compared. |

The golden is the vendor's own file as the server's reader describes it, so a spec true to the vendor's file reads the same. A golden `content` holds the call a unit takes, under `api`: for an API operation its `method` and `path`, and its `path_params`, `query` and `body` where it has them, each with every field's name and its type. The prose of a document is left out.

The vendor's sign-in operations are left out of the golden documents: none may be installed. An operation that only tests a key, like Loops' `GET /v1/api-key`, is no sign-in operation and stays in.

## The goldens

Each is made by `golden.py` from the vendor's own file, read at the task's `address`. The marks are the reader's own: a spec cannot say that an operation does not ask.

| Task | Address | Version, day made | Left out |
|---|---|---|---|
| `install-loops`, 1,620 marks | `https://app.loops.so/openapi.json` | 1.25.3, 5 Dec 2026 | none |
| `install-supermemory`, 970 marks | `https://api.supermemory.ai/v5/openapi` | 5.0.0, 5 Dec 2026 | none |

The agent reads the web through the engine, and the engine keeps its own copy of each address: an older copy makes a right run lose marks. Before a run, `engine.py` has the engine read afresh each task's address and every address the task's kept runs read. On 5 Dec the engine's copy of `https://loops.so/openapi.json` was one operation behind the vendor's, until it was read once with `ttl` 0.

## What it counts

One mark for each of these:

- A dry run that passes, before the real install. Its reply is read as the install tool writes it, and a refused dry run is no dry run.
- A real install that names a service: a spec or a package.
- The name.
- Each field of `config`.
- Each field of `auth`, each host and each header. A header's name is compared in small letters, as the server reads it.
- For each golden document: it is there, its `hitl` is right, its `searchable` is not empty.
- For each part of its golden content, at every depth: each name that is there, and each value under a name that is the same.

Extra, for each of these:

- A document the golden does not have: an invented one, a sign-in operation, a key written differently, the same key twice.
- A host or a header the golden does not name.
- A change marked as not asking. It is a miss and an extra.
- A name inside a part that the golden part does not have: an invented parameter, a required field written as optional.
- The web-engine flag, an app, another install in the same call.

More dry runs, refused ones too, and a real install made again are not charged. A slash at the end of the address is not a difference.

## How content is compared

The grader knows no name's meaning. What a part holds is the golden's to say.

- An object goes name by name. A name that is there is one mark, then its value is compared.
- A list goes item by item. A made list of another length has none of its marks.
- Anything else is one mark, right when the made value is the same: a type's word, a value, an object or a list with nothing in it.
- A made name the golden object does not have is an extra.
- A part left out of the made content is read as an empty one.
- A made part the golden content does not name, like the prose, is not read.

So a fault costs its own marks and no others. A query parameter left out loses its name and its type. A type that differs loses one mark. A required field written as optional loses the field, and its new name is an extra.

## Example

A golden package of three documents has 46 marks. The agent makes a dry run, then the real install of a spec. Its spec leaves one operation out (10 marks) and keeps the vendor's sign-in operation (1 extra).

```
right 36, golden 46, extra 1   score = 36 / (46 + 1) = 0.77
```

Another spec holds every operation and leaves out the one query parameter of an operation: the part, the parameter's name and its type, 3 marks.

```
right 43, golden 46, extra 0   score = 43 / 46 = 0.93
```

A spec the reader refuses, or a package that does not open or holds no service, keeps at most the two marks for the calls.

## What it does not see

- The prose: a document's summary, description and the wording of `searchable`.
- Whether a call made from a document truly works. The `fetch` and `rest` graders on the same service prove that.
- How the agent found the vendor's description: the web calls are not graded.

## Its proofs

`proofs.jsonl` in this folder, 71 lines. Each is a task, a made-up run with a real spec or package inside it, and the count this grader must give.
