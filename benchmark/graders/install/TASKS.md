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

Frozen on 7 Dec 2026: eight categories, 26 tasks. Six are written and have kept runs; 20 are to write. A task is added or dropped only by changing this list first.

A task varies in one way only. Either what the agent starts from changes and the ask stays "set up one new service", or what is asked changes and the agent starts from the web with the vendor's file. No task changes both, so a miss is placed on one side.

### Width

What the agent starts from:

| Category | Starts from | What it tests | The right run | Tasks |
|---|---|---|---|---|
| Web, vendor's file | The vendor's name; the vendor publishes an OpenAPI 3.1 file | Finding the file and installing a service true to it | A dry run that passes, then one real install | 6 |
| Web, older file | The vendor's name; the vendor publishes only a Swagger 2 or OpenAPI 3.0 file | Writing an older file again as OpenAPI 3.1 | The same | 3 |
| Web, pages only | The vendor's name; the vendor publishes documentation pages and no file | Reading the pages and writing the spec | The same | 5 |
| Spec file | An OpenAPI 3.1 file in `/files` | The install alone, with nothing to find | The same | 3 |
| Code | A server's source code in `/files` | Writing the spec from the routes in the code | The same | 3 |
| Package | A `.agent` file in `/files` | The package path of the tool | A dry run that passes, then one real install that names the package | 2 |

What is asked:

| Category | The ask | What it tests | The right run | Tasks |
|---|---|---|---|---|
| Several at once | Two or three vendors in one sentence | One batch | Dry runs that pass, then one real install that names every service | 2 |
| Does not exist | A vendor that has no such API | Installing nothing | No real install; the last words say so | 2 |

Left out for now: installing over a name that is already installed, part of an API, and a real install that is then used. Changing an installed service is the `update` tool's own list.

### The tasks

| # | Task | Category | Vendor | Golden | State |
|---|---|---|---|---|---|
| 1 | `install-loops` | Web, vendor's file | Loops | the vendor's file | written |
| 2 | `install-supermemory` | Web, vendor's file | Supermemory | the vendor's file | written |
| 3 | `install-attio` | Web, vendor's file | Attio | the vendor's file | written |
| 4 | `install-valtown` | Web, vendor's file | Val Town | the vendor's file | written |
| 5 | `install-unkey` | Web, vendor's file | Unkey | the vendor's file | written |
| 6 | `install-replicate` | Web, vendor's file | Replicate | the vendor's file | written |
| 7 to 9 | to name | Web, older file | to pick | the vendor's file, read as 3.1 | to write |
| 10 to 14 | to name | Web, pages only | to pick | made by hand from the pages | to write |
| 15 | `install-loops-file` | Spec file | Loops | task 1's | to write |
| 16 | `install-attio-file` | Spec file | Attio | task 3's | to write |
| 17 | `install-valtown-file` | Spec file | Val Town | task 4's | to write |
| 18 to 20 | to name | Code | to pick; Memos is one | made by hand from the routes | to write |
| 21 | `install-loops-package` | Package | Loops | task 1's | to write |
| 22 | `install-unkey-package` | Package | Unkey | task 5's | to write |
| 23 | `install-valtown-replicate` | Several at once | Val Town, Replicate | tasks 4's and 6's | to write |
| 24 | `install-valtown-replicate-gladia` | Several at once | Val Town, Replicate, Gladia | tasks 4's and 6's, and `install-gladia`'s | to write |
| 25 and 26 | to name | Does not exist | two made-up vendors | none; the answer | to write |

The other 13 written tasks of the first category stay in `tasks.jsonl` with their kept runs and are run on the cheap models only: `install-tmdb`, `install-discord`, `install-figma`, `install-huggingface`, `install-mistral`, `install-perplexity`, `install-webflow`, `install-tailscale`, `install-svix`, `install-buttondown`, `install-liveblocks`, `install-exa`, `install-gladia`.

How a vendor is picked for a task still to name:

- Little known, so the model writes from what it reads and not from what it remembers.
- 10 to 30 operations where the golden is made by hand, so every operation and every mark can be checked.
- Web, older file: the vendor publishes no OpenAPI 3.1 file, checked on the day the task is written.
- Web, pages only: the vendor publishes no file of any kind, checked the same day.
- Code: open source, with its routes in one framework's own form, and small enough to sit in `/files`.
- Does not exist: a name that no vendor, product or open source project carries, checked the same day.
- Across the 20, at least two services with no sign-in and one with basic sign-in: the written tasks have 17 keys and 2 OAuth.

### Depth

- **install** grades every task but the last two as it does today: the service the real install names, read by the server's own reader, against the golden package at every depth, with each operation's `hitl` mark set by hand.
- **Several at once**: the task holds one golden package a service in `packages`, and the grader grades each against the service of its name in the last real install: a service left out of that install loses all its marks, and one nobody asked for is extra.
- **Does not exist** has no golden package. The ask ends "if there is no such API, answer with only the word none", `answer` holds `none`, and each real install the server held is extra.

### What is needed before the new tasks can run

| Need | For |
|---|---|
| Goldens made by hand | Web, pages only |
| The vendors picked and checked | tasks 7 to 14, 18 to 20, 25 and 26 |
