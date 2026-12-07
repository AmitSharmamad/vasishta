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

One category today: a vendor that publishes an OpenAPI 3.1 file, set up from the web by its name alone. Twenty tasks, 113,619 marks, listed with their addresses in [README.md](README.md). The depth is the grader's: every name and every type of every operation at every depth, against the vendor's file as the server's own reader describes it, with each operation's `hitl` mark set by hand. A vendor with documentation pages and no published file is not tested yet.
