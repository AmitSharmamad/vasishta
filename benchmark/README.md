# The set-up benchmark

O(1) tools: a service is pure documentation that an agent can set up.

An agent is asked to set a service up. It finds the service's documents on the web, writes the
service's package, installs it on the user's yes, and the service is ready to be called. No code
is written for the service, and the agent's calls are the same before and after.

## The experiment

One command, from the repository root:

```bash
uv run --project vasishta python benchmark/cli.py run --service notion --title "Notion" --source https://developers.notion.com/openapi.json --model openrouter:openai/gpt-6-luna
```

1. It pulls the vendor's own file from `--source` and writes the oracle: the package that file
   sets up, at `truth/<service>/<service>.agent`.
2. It takes every service but the engine out of the benchmark's own world, so the agent starts
   from the engine alone.
3. The model sets the service up and installs its package on the user's yes.
4. The package the agent wrote is compared with the oracle, and the grade is printed:

```
service     notion, set up by openrouter:openai/gpt-6-luna
address     right
sign-in     wrong: it cannot call an API
operations  68 of 68
marks       42 of 68
result      FAIL
run         34 model calls, 656767 tokens in, 148.9 s
```

`cli.py check` is the same experiment with no model: a scripted agent writes the oracle's own
package for a small service that exists nowhere, so its grade has to be a pass.

## The grade

No model grades a set-up. The oracle and the agent's package are the same kind of file, in the
one shape a package has, and four things are compared.

| What | Right when |
|---|---|
| Address | It is the vendor's |
| Sign-in | It is a scheme that calls an API, the oracle's scheme (for a key: its place, name and prefix), with the vendor's hosts and no other, and it lets through each header the vendor needs on a call |
| Operations | Every operation of the oracle is there, by method and path, and none beside |
| Marks | On each operation, `hitl` is the oracle's: a GET, HEAD or OPTIONS does not ask, every other method does |

A set-up passes when all four are right. The oracle is cut from the vendor's file by the server's
own cutter, the way `apps/services.py` writes a package. `tests/test_grade.py` proves the grader:
the oracle itself passes, and each break, one at a time, fails its own check.

## What the agent is asked for

The task's words are `TASK` in `lab/run.py`, the same for every service. They ask for a package
with a service and no app, name the two files the agent writes it by, and state the rule for
marks. Those two files are put in the agent's files by `setup`: `package.shape.json`, a
package's shape as the server's own models state it, and `tinyfish.agent`, a real package.

## The agent

The agent here is the world alone: a model, the world's fixed calls, the sandbox, and the user's
yes where a call asks for it. Everything else is off, because it is another feature and would be
measured apart.

| Part | Here |
|---|---|
| The world's calls | On: every call the server declares as the world's, the same for every service |
| The sandbox | On: this folder's own container, with no network |
| The web engine | On: tinyfish, installed and pinned before any run, and named in the words the agent is told |
| The user's yes | On: given only to one package that is the service under test, with no app and no claim on the web |
| Pointers, the window and its tools | Off |
| Citations on calls | Off: a call carries its own fields and one line of reason |
| The judge | Off |
| Memory and injection | Off |
| The click logs | Off: search ranks by meaning alone |
| Drawing | Off |

Nothing under `vasishta/` changes. The world, the tool wrapper and the model builder are imported
from it as they are.

## Commands

From the repository root, each as `uv run --project vasishta python benchmark/cli.py <command>`.

| Command | What it does | Calls |
|---|---|---|
| `setup` | Makes the database, the user and the folders, installs and pins the engine, puts the shape and the example in the agent's files | The local embedder |
| `key` | Asks for the engine's key at a hidden prompt and seals it for the benchmark's user | Nothing |
| `check` | The experiment with a scripted agent; it must print a pass | The local embedder |
| `run --service s --title "S" --source URL --model provider:name` | The experiment | The vendor for its file, the model, the web engine |
| `truth --service s --source URL` | Pulls the vendor's file and writes the oracle | The vendor for its file |
| `grade --service s` | Grades the service's last run again | Nothing |
| `calls --service s --model provider:name` | Ten call tasks on the installed service, each composed call checked against the vendor's file; nothing is sent | The model |

The sandbox is started once with `docker compose -f benchmark/compose.yaml up -d`. Records land
in `benchmark/runs/`, which git ignores.

## What is here

| Path | What |
|---|---|
| `instructions.md` | The frozen words the agent is told; all but the first line are the server's own |
| `compose.yaml` | The benchmark's own sandbox: the server's image, this folder's files |
| `lab/config.py` | Where things are, and the server's config with all else off |
| `lab/db.py` | The benchmark's database, loaded from the server's init files |
| `lab/agent.py` | The world-only agent: the fixed calls, the gate, the graph |
| `lab/driver.py` | One turn: every pause answered, the user's yes kept narrow |
| `lab/scripted.py` | A model that plays a fixed script, for the free proof |
| `lab/truth.py` | The oracle: a vendor's file pulled and set up as the server cuts one |
| `lab/grade.py` | The grader: the agent's package against the oracle, four checks |
| `lab/run.py` | The place made once, the free proof, the experiment |
| `lab/calls.py` | The call test: tasks drawn from the vendor's file, run with nothing sent, each call checked |

## Not here yet

| What | Why it waits |
|---|---|
| Each vendor's own source | Only Notion's is known; the others have to be found and checked by hand |
| One command over many services | The experiment runs one service at a time |
| Vendors whose file names no server address | The oracle cannot be cut from such a file |
