# Vasishta code style

How code in `vasishta/` is written. Read this before writing or changing a line of it.

The code holds the pattern and the tools hold the limits: `lint/rules.py`, ruff, mypy and the import contracts in `pyproject.toml`. This file says the rules in words. Every rule names where it comes from: *Amit* (his rule, as he said it), *lint*, *ruff*, *mypy* or *contract* (a tool refuses the line), *code* (what the files already do).

It covers the Python backend. The interface has its own guide, `frontend/DESIGN.md`, and its own checks, `frontend/eslint.config.mjs`. `dataset/` is not under these checks today.

**Contents**
1. Principles
2. What the lint refuses
3. What ruff and mypy refuse
4. Names
5. Where code lives
6. Shapes to copy
7. Functions and data
8. SQL
9. Words
10. Tests
11. Moving code
12. Checks
13. Before you show a diff

---

## 1. Principles

These come first. When two rules conflict, the principle wins.

1. **Nothing new without asking.** A new name, file, folder, table, column, flag, hook, branch, kind, type, layer or dependency is proposed first: two or three plain candidates, one recommended, then wait for the go. A bug report is not a go. "Fix it" is a go for the smallest obvious change, never for a new mechanism. *Amit*
2. **Follow the pattern.** A new thing is written like the thing beside it. Read the neighbouring file first, then copy its shape, its names and its order. *Amit*
3. **No unnecessary code.** Every line is needed by the task in hand and can say why it is there. Nothing for a caller that does not exist yet. When unsure, leave the line out. *Amit*
4. **One owner per rule.** A rule lives in one module. Every other place declares its use through a type, a trait or a row, and never states it again. When a fix is the same line in several files, stop and find the owner. *Amit*
5. **No regex. No `_name` functions.** Ever. *Amit, lint*
6. **No jargon.** Plain words in names, docstrings, comments, messages and replies. *Amit, lint*
7. **Touch only what was asked.** No existing line is deleted, renamed, reformatted or fixed on the way. *Amit*
8. **A violation is discussed, never fixed unasked.** List it with its file and line, and wait. *Amit*

## 2. What the lint refuses

`lint/rules.py`, over `src`, `tests` and `lint`. One finding per broken line.

- `import re`. Read a format with the library that owns it (`json`, `yaml`, `urllib.parse`, `email.message`, `CronTrigger`), or with `str` methods: `split`, `partition`, `startswith`, `removeprefix`.
- A function whose name starts with `_`, and every magic method but `__init__`. The one exception is a method of a class built on an outside package's class, which names its own.
- A banned word in any name: `rung` `law` `verdict` `taint` `provenance` `span` `lane` `channel` `budget` `ledger` `pager` `syscall` `evidence` `escalate` `escalation` `holder` `rota` `pulse` `door` `ride` `worlds` `brain` `slug` `thread` `session` `operator` `person` `sub` `ref` `refs` `ctx` `cfg` `utils` `helpers` `common` `misc` `shared` `tmp` `temp`.
- A name ending in `v1` `v2` `new` `old` `legacy` `impl` `compat` `shim`.
- `Any`.
- `getattr`, `hasattr`, `setattr`, `print`.
- `global`, an attribute set on a module-level object, a lambda at module level, a function inside a function.
- An import below the top of the file or inside a body. `TYPE_CHECKING`.
- A read of the environment outside `config.py`.
- A blocking call inside `async def`: `open`, `time.sleep`, `subprocess`, `urlopen`, `requests`, `psycopg.connect`.
- A file over 300 lines, a function over 40, a docstring over 3, more than 15 comments for every 100 lines.
- `type: ignore`, `noqa`, a `# ---` banner.
- A pointer formed or parsed outside `pointers.py`.

## 3. What ruff and mypy refuse

- ruff runs every rule it has, at 100 columns. The nine it leaves out are named in `pyproject.toml`, each with its reason. *ruff*
- A function has at most 5 arguments, 6 branches and 3 returns, and a complexity of 6. *ruff*
- mypy is strict, with the pydantic plugin, over `src`, `tests` and `lint`. *mypy*
- An exemption is one per-file line in `pyproject.toml` with its reason beside it, never a comment in the code. A new one is asked first. *lint, Amit*

## 4. Names

- **No name Amit did not choose.** Use the name that exists. A new one is proposed, never invented and committed. A name that fits the pattern is still a new name. *Amit*
- **One thing, one name, everywhere:** `host`, `connection`, `user_id`, `call`, `config`, and `me` for the signed-in user of a route. *code*
- **The container says the noun; the name says only the rest.** `Service.get`, `Timer.write`, `rest/send.py`. Never `get_service`, `save_timer`, or `webhook_register` in `webhook/`. No `get_`, `do_`, `handle_`. *Amit*
- **A function is one word** wherever one word says it, nine in ten today: the one thing it does (`check`, `send`, `verify`, `publish`) or the thing it answers (`facets`, `scope`, `words`, `path`). A second word only when one cannot say it: `by_id`, `for_service`, `user_of`. *code*
- **A class is one noun for one thing:** `Service`, `Timer`, `Hit`. What a tool takes ends in `Call`; what a `jsonb` column holds ends in `Config`. *code*
- **A constant is UPPER and short** (`COLUMNS`, `WRITE`, `REACH`). **A type is Capitalised** (`Ranked`, `Side`, `Standings`). *code*
- **No short forms.** `cfg`, `ctx`, `tmp` and `ref` are refused. A single letter only inside a comprehension or a sort key. *lint, code*
- **User, never person or operator. Chat, never thread or session.** *Amit, lint*

## 5. Where code lives

- Four folders under `src/vasishta`: `agent/`, `kernel/`, `world/`, `presentation/`. Beside them only `config.py`, `host.py` and `pointers.py`. *code*
- Every file has an owner folder. Nothing new sits flat, and there is no `utils`, `helpers`, `common` or `shared`. *Amit, lint*
- One file per concern, named for it in one word. In a protocol's folder: `call.py` what the tool takes and answers, `config.py` what its service row holds, then a file per step (`checks.py`, `credential.py`, `send.py`, `result.py`). *code*
- A tool's file is its signature only. The logic lives with its protocol, its database or its own folder. *Amit*
- `__init__.py` is empty, or one docstring line. *code*
- Imports are absolute and at the top. *lint, ruff*
- Who may import whom is the seven contracts in `pyproject.toml`, and their names are the rules: *contract*
  - protocols and databases never import each other
  - only tools know the tools
  - a tool is a signature: no wire of its own
  - services depend on a tool's protocol or database, never the other way round
  - search ranks rows; it knows no plug
  - presentation knows no world, kernel or agent
  - security knows no protocol
- A new file or folder is asked first. *Amit*

## 6. Shapes to copy

Each of these is written one way. Open the file named and write the new one like it.

| A new | Is written as | Copy |
|---|---|---|
| Tool | One file: a docstring, `NAME`, `DESCRIPTION`, `TRAITS` for a world tool, and one `async def` with the tool's name that takes `(host, connection, user_id, call)` and answers a typed result. Then one line in `SIGNATURES`. | `agent/tools/world/schedule.py`, `agent/tools/signature.py` |
| Call | `XCall`: frozen, `extra: forbid`, with a `Field(description=…)` in plain words on each field the model has to be told about. | `world/timer/call.py` |
| Table row | One frozen model named for the row. Its SQL as constants above it (`COLUMNS`, `WRITE`). Its queries as classmethods that answer `Self`. | `world/timer/timer.py` |
| Config in a `jsonb` column | `XConfig`: frozen, told apart by a `Literal` field. The union, and one line for the new member, in the registry. | `world/protocols/rest/config.py`, `world/security/registry.py` |
| Route file | A frozen dataclass that holds what its routes need, `host` and `connections`. `routes()` lists one line per route. Each handler's docstring opens with the method and the path. | `agent/http/timers.py` |
| Refusal | `raise Refused(Refusal.X, message)`, a word from the closed list. A new word is asked first. | `world/core/refusals.py` |
| Pointer field | A type from `pointers.py`. Nothing else forms or parses a pointer. | `pointers.py`, `world/timer/call.py` |
| Setting | A typed field on `Config`, read once from `VASISHTA_*` in `config.py`: an address, a key, a port, a limit. A switch only when Amit orders one. | `config.py` |

## 7. Functions and data

- Functions by default. A class is a row, a call, a config, or state that outlives a call. *Amit*
- Data is a frozen pydantic model or a frozen dataclass, never a dict past the wire edge. *Amit, code*
- `async` where there is I/O, plain everywhere else. A function on the database takes `connection: AsyncConnection[Row]` and is generic in `[Row]`. *Amit, lint, code*
- What reaches outside comes from the `Host`: the pool, the http client, the embedder, the seal. A tool opens no wire of its own. *contract, code*
- A step that cannot go on raises `Refused` with a word from the one list. `ValueError` only inside a pydantic validator or at boot. There is no second exception class. *Amit, code*
- Catch the one outside error by name and raise `Refused` from it. *code*
- A branch needs a named input case. No fallbacks, no tidying of inputs, no defensive checks on typed inputs, no clever one-liners. *Amit*
- Read, then a typed model, then render. Choose by type with `isinstance` on a closed union, or through a registry; never by guessing from a string or a shape. *Amit, code*
- One return type; a value or none only where absence is a normal answer. *Amit*
- A limit, a size or a count is a named constant with a `#:` line that says why that value, or a field on `Config`; not a bare number in the code. *Amit, code*
- A list that exists in the code is derived from its owner, never written again by hand: `', '.join(PLUGS)`, `", ".join(KINDS)`. *Amit, code*
- A yes-or-no argument is keyword-only: `*, lifted: bool`. *ruff*
- `assert` only to tell the type checker that a row which must exist does. *code*
- A lambda only as a sort key, in place. *lint, code*
- No decorators of our own. Nothing at module level that changes. *Amit, lint*

## 8. SQL

- A new table or column is asked first. Touch SQL only when the task cannot be done without it. *Amit*
- One `init.sql` per schema, `world/init.sql` and `agent/init.sql`. It only creates. *Amit*
- A table is named for its rows. A column is something queried or joined; everything else goes in a typed `config jsonb` whose shape its model fixes. *code*
- Every foreign key has a delete rule. A closed list is a `CHECK`. A column that needs saying has a `COMMENT`. *Amit, code*
- SQL text is built from constants only; every value travels as a parameter. *code*
- A statement is a module constant named for what it answers (`NEAREST`, `LISTED`, `STANDINGS`), above the model that runs it. A table is written with its schema: `world.timers`. *code*

## 9. Words

- Every file opens with one line that says what the file is. It names the thing; it is not a command. *code, ruff*
- A function's docstring is one line: what comes back, and what happens at the edge. Leave it out when the name says it all. Three lines at most. *code, lint*
- `#:` on the line above a constant or a field says what it is and why this value. A plain `#` comment is rare and says why, never what. No banners. *Amit, lint, code*
- A message to the model or the user is a plain sentence that says what is wrong and what to give: `endpoint must be a path starting with '/'`. *code*
- Plain words, no metaphors. *Amit*
- No dashes as punctuation: a colon, a comma, a semicolon or a full stop. *code*

## 10. Tests

- The folders mirror the source: `tests/world/timer/` for `world/timer/`. *code*
- A test's name is the sentence it proves: `test_an_unknown_id_or_another_users_refuses`. *code*
- Plain functions. No test classes, no mocks, no patching. *code*
- The database is real: the `connection` fixture is one transaction, rolled back. What lies outside is a small local stand-in from `tests/world/fakes.py`. *code*
- Every test file opens with one line that says what it proves. *code*
- Tests are linted and typed like the source. *lint, mypy*

## 11. Moving code

When code moves, to another file or another repository: *Amit*

1. It arrives exactly as it was. Only the import path of a moved module changes.
2. Nothing is written that the move itself does not need.
3. No name he did not choose.
4. No new concept: no table, flag, hook, plug, type or layer.
5. The goal is separation of concerns. A violation of it is listed and discussed, never fixed on the way.

## 12. Checks

From `vasishta/`, before a diff is shown: *Amit*

```bash
uv run ruff check <the files you changed>
uv run ruff format <the files you changed>
uv run mypy
uv run python -m lint
uv run lint-imports
uv run pytest
```

Format and fix only the files you changed, by name; never a folder. *Amit*

## 13. Before you show a diff

- Is there a name, file, table, column, flag or branch in it that nobody asked for? Take it out, or ask.
- Is there a file beside this one that does the same kind of thing, and does the new code read like it?
- Is every line needed by the task?
- Is the rule it touches still owned by one module?
- Did the checks pass on the files that changed?
- Does the report say what moved, what is new and what was dropped?
