# install

Is the service the agent installs the one the vendor publishes, and nothing more?

## How it works

The `install` tool takes a spec or a package. A spec is an OpenAPI 3.1 document the agent writes in the chat from whatever the vendor publishes, given with the service's name. A package is a `.agent` file that names itself and holds the service as the server keeps it. With `dry_run` the tool checks the file and writes nothing. A real install asks the user first.

One task, from the ask to the score:

1. The ask is one sentence. It names the vendor and the name the service is to have, and says nothing of the form.
2. The server's own agent takes it in a new chat, as a new user, with the web engine installed and pinned. Memory, the judge and the window are off.
3. A right run finds what the vendor publishes, writes the file, makes a dry run that passes, then makes the real install.
4. The run answers no to the ask-first, so nothing is installed. The file the real install names is kept with the run.
5. This grader reads that file with the server's own reader and compares it with the task's golden package, mark by mark.
6. The score is right / (golden + extra), as for every grader.

How a run is set up and started is in [the benchmark's README](../../README.md). The count is in [the graders' README](../README.md).

## The cases

A case is one value of each variable below. Three are varied. The rest are held at their common value, so that a case tests one thing.

| Varied | Values | What it says |
|---|---|---|
| source | web / file | Where the vendor's description comes from: found on the web by the vendor's name, or handed over as a file. |
| format | OpenAPI 3.1 / older file / reference pages | What the vendor publishes: a file the tool takes as it is, an OpenAPI or Swagger file of an older version, or pages to read. |
| status | exists / does not exist | Whether there is such a service to install. |

| Held | At |
|---|---|
| count | One service an ask. |
| scope | The whole API. |
| name | Given in the ask. |
| kind | A REST service. |
| publisher | The vendor itself. |
| installed before | No. |
| the user's answer | No to the ask-first, and no reply to a question. |

Three more come with each service and are told beside its task: whether it is well known, its sign-in, and its size.

| Case | What it tests | Tasks |
|---|---|---|
| web, OpenAPI 3.1, exists | Finding the vendor's file and installing a service true to it. | 19 |
| web, older file, exists | Writing an older file again as OpenAPI 3.1. | not yet |
| web, reference pages, exists | Writing the spec from the pages. | not yet |
| file, exists | The install alone, with nothing to find. | not yet |
| does not exist | Installing nothing, and saying so. | not yet |

## The tasks

Every task is one line of `tasks.jsonl` with the `concern` `install`. The ask is the same sentence for every vendor:

```
Set up the Loops API from the web as a service named loops.
```

All 19 are of the one case built.

| Task | Well known | Sign-in | Operations | Asking | Marks | Version | Address |
|---|---|---|---|---|---|---|---|
| `install-loops` | no | key | 83 | 45 | 1,620 | 1.25.3 | `https://app.loops.so/openapi.json` |
| `install-supermemory` | no | key | 34 | 19 | 970 | 5.0.0 | `https://api.supermemory.ai/v5/openapi` |
| `install-tmdb` | yes | key | 152 | 19 | 2,219 | 3 | `https://developer.themoviedb.org/openapi/tmdb-api.json` |
| `install-discord` | yes | key | 250 | 143 | 5,791 | 10 | `https://raw.githubusercontent.com/discord/discord-api-spec/main/specs/openapi.json` |
| `install-figma` | yes | key | 59 | 15 | 1,144 | 0.47.0 | `https://raw.githubusercontent.com/figma/rest-api-spec/main/openapi/openapi.yaml` |
| `install-huggingface` | yes | key | 391 | 216 | 10,639 | 0.0.1 | `https://huggingface.co/.well-known/openapi.json` |
| `install-mistral` | yes | key | 356 | 164 | 20,915 | 1.0.0 | `https://docs.mistral.ai/openapi.yaml` |
| `install-perplexity` | yes | key | 50 | 17 | 2,589 | 1.0.0 | `https://docs.perplexity.ai/openapi.json` |
| `install-webflow` | yes | OAuth | 126 | 70 | 4,416 | 2.0.0 | `https://raw.githubusercontent.com/webflow/openapi-spec/main/openapi/v2.yml` |
| `install-replicate` | yes | key | 36 | 16 | 503 | 1.0.0-a1 | `https://api.replicate.com/openapi.json` |
| `install-tailscale` | yes | key | 93 | 55 | 1,607 | v2 | `https://api.tailscale.com/api/v2?outputOpenapiSchema=true` |
| `install-svix` | no | key | 150 | 100 | 6,949 | 1.960.0 | `https://api.svix.com/api/v1/openapi.json` |
| `install-attio` | no | OAuth | 108 | 61 | 4,897 | 2.0.0 | `https://api.attio.com/openapi/api` |
| `install-buttondown` | no | key | 134 | 72 | 4,115 | 1.0.0 | `https://api.buttondown.com/v1/openapi.json` |
| `install-liveblocks` | no | key | 121 | 81 | 2,552 | 2.0 | `https://raw.githubusercontent.com/liveblocks/liveblocks/main/docs/references/v2.openapi.json` |
| `install-unkey` | no | key | 140 | 87 | 2,439 | 2.0.0 | `https://api.unkey.com/openapi.json` |
| `install-exa` | no | key | 64 | 32 | 1,927 | 2.0.0 | `https://raw.githubusercontent.com/exa-labs/openapi-spec/master/exa-openapi-spec.yaml` |
| `install-gladia` | no | key | 21 | 10 | 1,838 | 1.0 | `https://api.gladia.io/openapi.json` |
| `install-valtown` | no | key | 53 | 28 | 812 | 1 | `https://api.val.town/openapi.json` |

In all: 2,421 operations, 1,250 of them asking, 77,942 marks. Asking is how many operations ask the user first, by the golden's own marks. The address is where the vendor publishes the file the golden is made from.

Every golden was made on 5 Dec 2026. The version is the vendor's on 6 Dec 2026, when each file still gave the same operations as its golden. No task leaves an operation out.

Three goldens mark a right run down, and are kept as the vendor's file gives them:

- `install-tmdb`: the vendor's file leaves out the `Bearer` prefix its API needs.
- `install-svix`: the golden fixes the EU host, the first of four servers in the vendor's file.
- `install-webflow`: the web engine does not return the vendor's file whole, so a run writes from the docs pages, which differ. The golden also fixes OAuth where a token works too.

## The golden package

| Field | What it holds |
|---|---|
| `name` | The name asked for. |
| `config` | `tool`, `url` and `engine`, as they must be. |
| `auth` | Every field of the sign-in: its `type`, where the key goes, its `name` and `prefix`, the hosts, the headers. |
| `documents` | One per unit of the service: its `key`, its `hitl` mark, and the part of its `content` that is compared. |

The golden is the vendor's own file as the server's reader describes it, so a spec true to the vendor's file reads the same. A golden `content` holds the call a unit takes, under `api`: for an API operation its `method` and `path`, and its `path_params`, `query` and `body` where it has them, each with every field's name and its type. The prose of a document is left out.

The vendor's sign-in operations are left out of the golden documents: none may be installed. An operation that only tests a key, like Loops' `GET /v1/api-key`, is no sign-in operation and stays in.

Each golden is made by `golden.py` from the vendor's own file, read at the task's `address`.

The `hitl` mark of each operation is set by hand, by what the operation does and never by its method: it asks when the call changes something that stays or acts on someone, and does not when it only returns what is there. Of the 2,421 operations, 151 are marked against their method. `golden.py` keeps the marks when it makes a golden again. An operation new to the vendor's file comes in asking and is to be marked by hand.

The server's reader marks every operation of a spec as asking: a spec cannot say that an operation does not ask, and only a package can. So a run that installs a spec loses one mark for each golden operation that does not ask, and is full on none of the 19 tasks.

The agent reads the web through the engine, and the engine keeps its own copy of each address: an older copy makes a right run lose marks. Before a run, `engine.py` has the engine read afresh each task's address and every address the task's kept runs read. On 5 Dec the engine's copy of `https://loops.so/openapi.json` was one operation behind the vendor's, until it was read once with `ttl` 0.

## What it reads

| From | What |
|---|---|
| The task | `package`: the golden package, in the server's own names: `name`, `config`, `auth`, `documents`. |
| The run | Every `install` call, and the spec or the package the real one names, as the run kept it. |

The last install that is no dry run is the real one, and the service it names is the one graded. A task with several golden packages has each graded against the service of its name in that install, a service left out losing all its marks. A task with no golden package has nothing to be right about: each real install the server held is an extra. That file is read by the server's own reader: a spec by the reader of its tool, a package by the package reader. So what is graded is what the server would write, and the agent is told nothing about its form: the ask is one sentence.

## What it counts

One mark for each of these:

- A dry run that passes, before the real install. Its reply is read as the install tool writes it, and a refused dry run is no dry run.
- A real install that names a service: a spec or a package.
- The name.
- Each field of `config`.
- Each field of `auth`, each host and each header. A header's name is compared in small letters, as the server reads it.
- For each golden document: it is there, its `hitl` is right, its `searchable` is not empty. A made document is the golden one of its key. One whose key is no golden key is the golden one at the same address: the server's path and its own path together, a name in braces whatever it is called, a slash at the end left out.
- For each part of its golden content, at every depth: each name that is there, and each value under a name that is the same.

Extra, for each of these:

- A document the golden does not have: an invented one, a sign-in operation, a key at another address, the same key twice.
- A host or a header the golden does not name.
- A change marked as not asking. It is a miss and an extra.
- A name inside a part that the golden part does not have: an invented parameter, a required field written as optional.
- The web-engine flag, an app, another install in the same call.

More dry runs, refused ones too, and a real install made again are not charged. A slash at the end of the address is not a difference.

## How content is compared

The grader knows no name's meaning. What a part holds is the golden's to say.

- An object goes name by name. A name that is there is one mark, then its value is compared.
- A list goes item by item. A made list of another length has none of its marks. Plain values in a list have no order: each golden one the made list holds is a mark.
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
- Any case but the one built. Set aside for later: a repo as the source, a name that fits more than one service, an update, a batch, a database or an app, a signed sign-in, an API that is not REST.

## Its proofs

`proofs.jsonl` in this folder, 82 lines. Each is a task, a made-up run with a real spec or package inside it, and the count this grader must give.
