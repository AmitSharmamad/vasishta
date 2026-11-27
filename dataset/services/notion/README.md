# Notion

The made-up company's Notion: 13 pages, 2 databases with 9 rows, and 5 comments. Each line is one record, and its fields are the arguments of the call that makes it, under Notion-Version `2025-09-03`. The load that sends them is not written yet.

## The files

| File | Call | Fields |
|---|---|---|
| `pages.jsonl` | `POST /v1/pages`, then `PATCH /v1/pages/{page_id}/markdown` | `parent`, `properties`, and `path` under `dataset/files/` |
| `databases.jsonl` | `POST /v1/databases` | `parent`, `title`, `initial_data_source` |
| `rows.jsonl` | `POST /v1/pages` | `parent`, `properties` |
| `comments.jsonl` | `POST /v1/comments` | `parent`, `rich_text` |

A page with a `path` gets that document as its content, sent as `{"type": "replace_content", "replace_content": {"new_str": <the document>}}`. A page without one is a section page with a title alone.

## How records point at each other

- `parent.page_id` holds a page's `key`. `notion-shared` is the one page you share with the integration; the load finds its id.
- `loomhaul-wiki` is the container: every other page and both databases sit under it, so `clear` moves that one page to the trash.
- A database's `key` names its one data source, the id rows and queries use: `parent.data_source_id` holds it.
- A comment's `parent.page_id` holds the key of the page or row it is on.

## What Notion does not let a script set

- **People.** The 64 people are not members of the workspace, so an owner is a name in a text property and a comment starts with the name of who wrote it.
- **Dates.** Every page is created when it is loaded. Where a date matters, a date property or the text says it.
- **Who wrote it.** Every page and comment is the integration's.

## Set up the workspace once

1. Make a new Notion workspace with you as its only member. A free workspace with a second member is capped at 1,000 blocks.
2. At notion.so/profile/integrations make an internal integration with read, update and insert content, and comments.
3. Make one empty page, open its menu, Connections, and add the integration. That page is `notion-shared`.
4. Copy the integration's secret into the keys file as `NOTION_TOKEN`.

Notion takes about three requests a second, so a load is about a minute.
