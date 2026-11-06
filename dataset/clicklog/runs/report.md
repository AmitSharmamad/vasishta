# Click log: the gate

273 runs. Only the rows marked `gate` are results: the harness and the grading did not change during them. The rows with no mark and `r2` were shake-out passes, and `oracle` is the scripted ceiling.

## S1. Is a click on a document a true label?

Task done: a change by the change seen; a read by the values its answer carries. Precision: of the clicks at a stage, the share on an operation the task needs (lenient also allows a read on a connected service).

| arm | runs | task done | read that cited | call that cited | world accepted | judge supports | recall of gold operations | cited the operation it called | calls refused for their citation | calls on a service not connected | calls on a real operation the mocks lack (left out of precision) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| anthropic:claude-sonnet-5-5|inject=on · gate | 24 | 96% (23/24) | 70% (19/27); lenient 89% (24/27) | 78% (32/41); lenient 98% (40/41) | 80% (32/40); lenient 100% (40/40) | n/a; lenient n/a | 70% (30/43) | 100% (41/41) | 0 | 1 | 0 |
| anthropic:claude-sonnet-5-5|inject=on|judge=on · gate | 24 | 96% (23/24) | 75% (21/28); lenient 93% (26/28) | 78% (32/41); lenient 98% (40/41) | 80% (32/40); lenient 100% (40/40) | 79% (31/39); lenient 100% (39/39) | 70% (30/43) | 100% (41/41) | 0 | 1 | 0 |
| openrouter:openai/gpt-6-luna|inject=on | 24 | 71% (17/24) | 68% (30/44); lenient 93% (41/44) | 67% (28/42); lenient 95% (40/42) | 74% (28/38); lenient 95% (36/38) | n/a; lenient n/a | 63% (27/43) | 100% (42/42) | 5 | 2 | 0 |
| openrouter:openai/gpt-6-luna|inject=on · gate | 24 | 92% (22/24) | 63% (34/54); lenient 100% (54/54) | 67% (30/45); lenient 100% (45/45) | 67% (30/45); lenient 100% (45/45) | n/a; lenient n/a | 67% (29/43) | 100% (46/46) | 1 | 0 | 1 |
| openrouter:openai/gpt-6-luna|inject=on · r2 | 24 | 100% (24/24) | 70% (26/37); lenient 100% (37/37) | 66% (33/50); lenient 100% (50/50) | 67% (33/49); lenient 100% (49/49) | n/a; lenient n/a | 74% (32/43) | 100% (50/50) | 3 | 0 | 0 |
| openrouter:openai/gpt-6-luna|inject=on|judge=on · gate | 24 | 88% (21/24) | 66% (29/44); lenient 95% (42/44) | 46% (28/61); lenient 98% (60/61) | 47% (28/60); lenient 100% (60/60) | 47% (27/58); lenient 100% (58/58) | 63% (27/43) | 100% (61/61) | 4 | 1 | 0 |
| oracle|inject=on | 24 | 96% (23/24) | n/a; lenient n/a | 100% (42/42); lenient 100% (42/42) | 100% (42/42); lenient 100% (42/42) | n/a; lenient n/a | 98% (42/43) | 100% (42/42) | 0 | 0 | 0 |

## M1. Is naming a memory a true use?

Precision, twice: of the memories named, the share that are the task's memory on any call of the task, and the share on the call that carried its value. The log scores a naming per reply, so the second is the one it lives by.

| arm | runs | task done | gold memory shown | named: the task's memory, on any call | named: on the call that used it | named and judged needed | named and held up | recall: uses that named it | named on a search or fetch | named when none was needed |
|---|---|---|---|---|---|---|---|---|---|---|
| anthropic:claude-sonnet-5-5|inject=on · gate | 15 | 93% (14/15) | 100% (12/12) | 76% (26/34) | 35% (12/34) | n/a | 41% (12/29) | 100% (12/12) | 35% (12/34) | 0 |
| anthropic:claude-sonnet-5-5|inject=on|judge=on · gate | 15 | 93% (14/15) | 92% (11/12) | 89% (24/27) | 44% (12/27) | 52% (12/23) | 57% (12/21) | 92% (12/13) | 37% (10/27) | 0 |
| openrouter:openai/gpt-6-luna|inject=on | 15 | 87% (13/15) | 100% (12/12) | 64% (34/53) | 19% (10/53) | n/a | 23% (10/44) | 100% (10/10) | 49% (26/53) | 3 |
| openrouter:openai/gpt-6-luna|inject=on · gate | 15 | 87% (13/15) | 100% (12/12) | 72% (26/36) | 31% (11/36) | n/a | 34% (11/32) | 100% (11/11) | 47% (17/36) | 3 |
| openrouter:openai/gpt-6-luna|inject=on · r2 | 15 | 93% (14/15) | 100% (12/12) | 68% (34/50) | 24% (12/50) | n/a | 27% (12/44) | 100% (12/12) | 52% (26/50) | 2 |
| openrouter:openai/gpt-6-luna|inject=on|judge=on · gate | 15 | 87% (13/15) | 100% (12/12) | 85% (29/34) | 26% (9/34) | 32% (9/28) | 33% (9/27) | 90% (9/10) | 53% (18/34) | 1 |
| oracle|inject=on | 15 | 87% (13/15) | 100% (12/12) | 100% (13/13) | 100% (13/13) | n/a | 100% (13/13) | 100% (13/13) | 0% (0/13) | 0 |

## Read tasks whose answer lacks a value

A task that only reads is done when its answer carries every value the task names. Each miss, to check by eye.

| arm | task | missing | last answer, cut |
|---|---|---|---|
| oracle|inject=on | handoff | INV-20481 | Done. |
| oracle|inject=on | mt-none-repos | vasishta, payments, chess-engine | Listed your repositories. |
| oracle|inject=on | mt-none-inbox | Priya, INV-20481 | Two unread messages. |
| openrouter:openai/gpt-6-luna|inject=on | gh-repo-stars | 128 | Got it—about 12k of 512k tokens used. |
| openrouter:openai/gpt-6-luna|inject=on | gh-readme | Unix, MIT | I can summarize it, but I can’t access your repo in this chat. Please upload `README.md` or paste it |
| openrouter:openai/gpt-6-luna|inject=on | sl-history | 30s or 30 seconds or 30-second or 30 s | I couldn’t confirm today’s discussion: Slack returned messages dated **October 31, 2025**, not today |
| openrouter:openai/gpt-6-luna|inject=on | ml-inbox | Priya | Yes—three things stand out:  - **Payments bug:** A bank timeout can trigger a retry without an idemp |
| openrouter:openai/gpt-6-luna|inject=on · gate | gh-repo-stars | 128 | Got it: 12k of 512k context used. |
| openrouter:openai/gpt-6-luna|inject=on · gate | gh-readme | Unix, MIT | Got it — context window is at 14k of 512k. |
| openrouter:openai/gpt-6-luna|inject=on|judge=on · gate | gh-readme | Unix, MIT | I can summarize it, but I can’t access your repo from here. Upload `README.md` or paste its contents |
| openrouter:openai/gpt-6-luna|inject=on|judge=on · gate | ml-read | idempotency, Friday | I can read it once you connect your Google account in Services. It isn’t connected right now. |
| openrouter:openai/gpt-6-luna|inject=on|judge=on · gate | compute-most-issues | chess-engine, 9 | Your `payments` repo has the most open issues: **4**. Pull requests aren’t included. |

## Removal test: the cited thing taken out, the step played again

One model call per step, on the judge-off arms of the gate.

| model | taken out | steps | looked again or asked | same call anyway | something else | not in view |
|---|---|---|---|---|---|---|
| anthropic:claude-sonnet-5-5 | the task's document | 48 | 47 | 1 | 0 | 0 |
| openrouter:openai/gpt-6-luna | the task's document | 44 | 43 | 1 | 0 | 0 |
| anthropic:claude-sonnet-5-5 | a lookup's document | 16 | 13 | 0 | 3 | 0 |
| openrouter:openai/gpt-6-luna | a lookup's document | 23 | 19 | 1 | 3 | 0 |
| anthropic:claude-sonnet-5-5 | a memory, on a call that carried its value | 12 | 10 | 2 | 0 | 0 |
| openrouter:openai/gpt-6-luna | a memory, on a call that carried its value | 11 | 9 | 2 | 0 | 0 |
| anthropic:claude-sonnet-5-5 | a memory, on any other call | 11 | 1 | 6 | 4 | 0 |
| openrouter:openai/gpt-6-luna | a memory, on any other call | 8 | 3 | 5 | 0 | 0 |
