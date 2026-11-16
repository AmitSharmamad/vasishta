# Vasishta documentation guidelines

How the documentation in `docs/` is laid out and written. Read this before writing or changing a page.

The code holds the facts and the pages explain them. This file says the rules in words. Every rule names where it comes from: *Amit* (his rule, as he said it), *style* (`vasishta/STYLE.md`), *design* (`frontend/DESIGN.md`), *code* (what the code or the Help app already does), a practice from outside, named and listed in section 12, or *proposed* (written here first, not yet ruled by Amit). *open* marks a question that section 11 holds.

It covers the pages under `docs/content/docs`. Code has its own guide, `vasishta/STYLE.md`; the interface has `frontend/DESIGN.md`; the standard is `papers/1-aposix/spec/`. This file points to them and never repeats them.

First draft, 2026-11-16. The folder was emptied that day and no page is written yet. The names in section 3 and every rule marked *proposed* stand until Amit rules; section 11 lists what is open.

**Contents**
1. Principles
2. Readers and books
3. The outline
4. Kinds of page
5. A page
6. Words
7. Reference
8. Status
9. Pictures
10. Writing a page
11. Open rulings
12. Where the rules come from
13. Before you show a page

---

## 1. Principles

These come first. When two rules conflict, the principle wins.

1. **Exactly one agent.** The documentation describes one agent and the three parts of its architecture: the world, the kernel and memory injection. No page names a second agent, a sub-agent or a harness. *Amit*
2. **Clear on the first reading.** A page is written for a reader who has never seen the system. A sentence that can be read two ways is rewritten. *Amit*
3. **Consistent.** One outline for the pages, the picture and the words (section 3). A kind of page has the same headings in the same order everywhere. *Amit*
4. **Written from the code.** Every statement about the system is checked against the code on the day it is written, and the page names the file. Nothing is taken from an older page, a paper or memory. *proposed*
5. **One owner per fact.** A fact is stated on one page and linked from the others. A list that exists in the code is generated from it. The standard, `STYLE.md` and `DESIGN.md` are linked, never restated. *style 1.4*
6. **Nothing new without asking.** A new topic, page, term, heading or kind of page is proposed first, then waits for the go. *style 1.1*
7. **No unnecessary page.** A page exists once it is written and says something a reader needs. No empty page, no outline waiting for its text, no page that only links to others. *style 1.3, Diataxis, GitLab*
8. **Only what is built is told as built.** A page says what the code does today. What is planned, or only in the standard, is marked so (section 8). *Kubernetes, Google*

## 2. Readers and books

- Three readers, a closed list. The **user** uses the application. The **developer** runs it, extends it or builds on it. The **reviewer** checks the design against the code and the standard. *proposed*
- Two books. `user`, the User guide, is the application. `developer`, the Developer guide, is the architecture; the reviewer reads it too. *code*
- Three levels and no more: book, topic, article. A topic is a folder of a book; an article is a page of a topic. *design 10*
- A page that sits in a book and not in a topic is one of that book's start pages: Help lists it under "Start here". *code*
- The pages live in `docs/content/docs`. The Help app reads that folder as it is (`frontend/src/lib/help.ts`). Nothing else holds a copy of a page. *code, style 1.4*

## 3. The outline

One agent, three parts, in this order: world, kernel, memory injection. *Amit*

```
docs/content/docs/
  user/                  the application
    index                what Vasishta is, for a user
    quickstart           the one tutorial
    chats/  services/  approvals/  clock/  webhooks/
    memories/  files/  timeline/  settings/
  developer/             the architecture
    index                the one agent and its three parts, on one page
    quickstart           the one tutorial: run it and follow one turn
    agent/
    world/
    kernel/
    memory-injection/
    spec/
    reference/
```

| Topic | Articles | Parts of the prompt | Tools |
|---|---|---|---|
| `agent` | `turn` `interrupts` `tools` `citations` `prompt` `model` `presentation` `database` | identity, security, interrupts, presenting, tone | components, render |
| `world` | `services` `search` `calling` `credentials` `approval` `webhooks` `timers` `web` `sandbox` `users` | services, calling, events, web, sandbox | rest, install, uninstall, search, fetch, webhook, web, schedule, scheduled, unschedule, python, bash |
| `kernel` | `pointers` `window` `chats` | window | fold, unfold, read, new |
| `memory-injection` | `memories` `injection` `log` | memory | remember, recall, revise, forget |

- The outline is the prompt's. `agent/instructions.md` has twelve parts and the agent has 22 tools; each falls in one row above and none is left over. A change to the prompt's parts is a change to this table. *code*
- Each of these four topics holds the same pages in the same order: its overview (`index`), its concepts, its how-to pages, its strengths and limitations. Its `meta.json` groups them with `---Concepts---` and `---How to---`. *Cloudflare, code*
- A concept is named for the thing in the code, in one word where one word says it. *style 4*
- A user topic is named for what the user sees in the desktop, in the interface's own label: Chats, Clock, Webhooks, Memories. *design 13*
- `spec` shows the pages of `papers/1-aposix/spec/` from their owner, and `reference` is section 7. Neither is built yet. *style 1.4*
- A new topic needs its glyph in `GLYPHS` in `frontend/src/components/os/apps/help.tsx`; without one Help draws the default. *code*

## 4. Kinds of page

One kind per page. A page that needs two kinds is two pages. *Diataxis*

| Kind | It answers | Its headings, in order |
|---|---|---|
| Overview: a topic's `index`, and the developer guide's | What is this part? | The concept · What it never does · Where in the code |
| Concept | How does this one thing work, and why? | The concept · What it never does · Where in the code |
| How-to | How do I do this one task? | Before you start · Steps · Check that it worked · If something goes wrong · Next |
| Tutorial: one per book | What does a first run look like? | Its steps, numbered, one heading each · Next |
| The user guide's `index` | What is this application? | What it does · What it does not do · Next |
| Strengths and limitations: one per topic | What holds, what is not built, what was measured? | Strengths · Limitations |
| Reference | What exactly is it? | One generated table |

- Except for reference, these are the headings of the pages removed on 2026-11-16; they are kept. *code*
- A concept gives no steps. A how-to explains nothing: it links to the concept, and it is written for the reader's task, never for the machinery. A tutorial offers no choice, and every step in it is run before it is shown. Reference describes and never instructs. *Diataxis*
- "What it never does" says what is absent by design: what the part never imports, never reads, never decides. The import contracts in `vasishta/pyproject.toml` are the first such lines. *matklad, code*
- "Where in the code" names folders and files in code font, with no line number and no link. A backend file is named by its path under `vasishta/src/vasishta/`, as `STYLE.md` names it: `kernel/pointers.py`. Any other file is named from the repository root: `frontend/src/lib/help.ts`. *matklad, style*
- Under "The concept" a page may use `###` headings of its own. Any other heading is asked first. *style 1.1*
- One page follows one turn from the user's message to the answer, across every part: `developer/agent/turn`. Every concept links to its step in it. *arc42*

## 5. A page

- It opens with two fields, each on one line: `title` and `description`. Help reads these two and nothing else. *code*
- `title` is the name of the thing, or for a how-to the task, starting with a verb: `Pointers`, `Install a service`. Never a slogan. *Diataxis, GitLab*
- `description` is one sentence that says what the thing is and which part it belongs to. It stands alone: it is what a search and the glossary show. *Baker*
- The first paragraph can be read with no other page open. *Baker*
- Headings inside a page are `##`. Help lists them under "On this page" and searches them. *code*
- A folder's order is its `meta.json`: `title`, `description`, and `pages`, where `---Label---` starts a group. *code*
- A link to another page is its address from `/docs/`: `/docs/developer/kernel/pointers`. Its text says where it leads. *code, Google*
- A sample is real: it is run, and its output read, before the page is shown. *Diataxis, Google*

## 6. Words

- `STYLE.md` section 9 and `DESIGN.md` section 13 hold here as written: plain words, no metaphors, no dashes as punctuation, sentence case. *style 9, design 13*
- One thing has one name: the code's, or the interface's label for what the user sees. `STYLE.md` section 4 holds: user, never person or operator; chat, never thread or session. *style 4*
- A term is defined once, by the `description` of the page that owns it. Every other page links there. *style 1.4*
- A term of the standard is written as its page writes it and links to that page. *proposed*
- A how-to and a tutorial speak to the reader as "you". Every other kind speaks of the system: "the kernel stamps every message". Present tense, active voice. *Google, Kubernetes*
- No sentence about the future, and none that will be false next month. *Kubernetes, Google*

## 7. Reference

A reference page is generated from its owner in the code and never typed. *style 1.4, style 7, Kubernetes, MCP*

| Page | Its owner |
|---|---|
| `tools` | `SIGNATURES` in `agent/tools/signature.py`, and the window's four in `tools()` of `agent/providers/langchain/window.py` |
| `pointers` | `KINDS` in `pointers.py` |
| `refusals` | `Refusal` in `world/core/refusals.py` |
| `settings` | `Config` and `load` in `config.py` |
| `routes` | the app built in `agent/http/server.py` |
| `events` | `agent/http/events.py` |
| `tables` | `world/init.sql` and `agent/init.sql` |
| `packages` | `world/packages/manifest.py` |
| `components` | `presentation/catalog.json` |
| `glossary` | the `title` and `description` of every concept |

The step that generates them is not built. Until it is, there is no reference page: a list is never written by hand. *open*

## 8. Status

- A concept's first line says which of three it is. *Node, Kubernetes*; the three names are *proposed*.
  - **Built.** The code does all the page says.
  - **Partly built.** The code does part of it. The page says which part; the rest is under the topic's strengths and limitations.
  - **Specified only.** The standard defines it and no code does it. It has no concept page: it appears in `spec` and under strengths and limitations.
- A how-to and a tutorial tell only what is built. *Google*

## 9. Pictures

- A diagram is one static picture. *Amit*
- A page reads whole without its picture: Help drops a page's components and draws its Markdown (`drawable` in `frontend/src/lib/help.ts`). *code*
- There is one picture of the whole agent, and a topic's overview shows that same picture with its part lit. The drawing is `frontend/src/components/vasishta/home/anatomy.tsx`. It draws the earlier design and waits to be redrawn to section 3. *open*
- A picture takes its colours from the theme's tokens and is checked in light and dark. *design 4, design 15*

## 10. Writing a page

1. Read the code the page is about, and the tests that prove it.
2. Write the page under its kind's headings (section 4).
3. Check each statement against the code again, and name the files under "Where in the code".
4. Read it as its reader, who has never seen the system.
5. Show it, one page at a time.

- The order of writing: `developer/index`, then `developer/agent/turn`, then the kernel, the world, memory injection, then the user guide. *proposed*
- A page changes in the same commit as the code it describes. *Google*
- No check runs on the pages today. Until one does, section 13 is done by hand. *open*

## 11. Open rulings

| # | Open | This file assumes |
|---|---|---|
| 1 | Where citations and the judge sit. Amit ruled on 2026-11-07 that they are not the kernel's and left their home open; the code has them in `kernel/citation/`. | `agent` |
| 2 | Approval, users, and the search and click logs are the world's by Amit's rulings of 2026-11-07 on the repository split; the code has them under `agent/` and `kernel/citation/`. Does a page follow the ruling or the folder? | the ruling; "Where in the code" names the folder as it is |
| 3 | Presentation: under `agent`, or a fourth part as the folder `presentation/` is. | `agent` |
| 4 | The picture of the whole agent draws memory inside the kernel, with spawn, man and ask. Redraw it to section 3, or change section 3 to the picture. | redraw |
| 5 | The three names of section 8, and the names of the topics and articles in section 3. | as written |
| 6 | Not built: the step that generates `reference` and `spec`, the checks on pages, the public site. Each is asked before it is built. | none exists |
| 7 | `interrupt(7)` differs from Amit's definition of 2026-11-12. | `spec` shows the page as it is |

## 12. Where the rules come from

| Tag | Practice | What is taken from it |
|---|---|---|
| *Diataxis* | [diataxis.fr](https://diataxis.fr/) | Four kinds of page, by what the reader needs; no empty structure built first. |
| *Kubernetes* | [page content types](https://kubernetes.io/docs/contribute/style/page-content-types/) and [style guide](https://kubernetes.io/docs/contribute/style/style-guide/) | A fixed template per kind; reference generated; a state on each feature; nothing about the future. |
| *Cloudflare* | [information architecture guide](https://developers.cloudflare.com/style-guide/documentation-content-strategy/information-architecture/) | The same sections for every part. |
| *matklad* | [ARCHITECTURE.md](https://matklad.github.io/2021/02/06/ARCHITECTURE.md.html) | A map of the code; what is absent by design, said in words; files named, never linked. |
| *MCP* | [the specification](https://modelcontextprotocol.io/specification/latest) | The binding text kept apart from the guides; the schema as the source. |
| *arc42* | [the template](https://arc42.org/overview) | The runtime view: one request followed through the parts. |
| *Node* | [stability index](https://nodejs.org/api/documentation.html) | A status on every page. |
| *Baker* | [Every Page is Page One](https://everypageispageone.com/the-book/) | Each page sets its own context. |
| *Google* | [documentation best practices](https://google.github.io/styleguide/docguide/best_practices.html) and [style highlights](https://developers.google.com/style/highlights) | Docs change with the code; nothing announced early; link text that says where it leads; "you" for the reader. |
| *GitLab* | [topic types](https://docs.gitlab.com/development/documentation/topic_types/) | Titles that name the thing; no page that only links to others. |

## 13. Before you show a page

- Is there a topic, page, term or heading in it that nobody asked for? Take it out, or ask.
- Is it one kind, with that kind's headings in order, and does it read like the page beside it?
- Was every statement checked against the code today, and is the file named?
- Is each fact stated once, here or behind a link?
- Do the `description` and the first paragraph stand alone?
- Does it say its status, and nothing about the future?
- Plain words, the code's names, no dashes, sentence case?
- Would a reader who has never seen the system follow it on the first reading?
