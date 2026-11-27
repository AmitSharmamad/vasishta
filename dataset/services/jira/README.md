# Jira

The made-up company's Jira: 3 projects, 6 versions, 25 issues, the status of 18 of them, 5 comments and 9 links to pull requests in GitHub. Each line is one record, and its fields are the arguments of the call that makes it, under REST API version 3. The load that sends them is not written yet.

## The files

| File | Call | Fields |
|---|---|---|
| `projects.jsonl` | `POST /rest/api/3/project` | `key`, `name`, `projectTypeKey`, `projectTemplateKey`, `leadAccountId`, `description` |
| `versions.jsonl` | `POST /rest/api/3/version` | `name`, `project`, `description`, `releaseDate`, `released` |
| `issues.jsonl` | `POST /rest/api/3/issue` | `fields` |
| `transitions.jsonl` | `POST /rest/api/3/issue/{issueIdOrKey}/transitions` | `issueIdOrKey`, `transition` |
| `comments.jsonl` | `POST /rest/api/3/issue/{issueIdOrKey}/comment` | `issueIdOrKey`, `body` |
| `remotelinks.jsonl` | `POST /rest/api/3/issue/{issueIdOrKey}/remotelink` | `issueIdOrKey`, `object` |

Descriptions and comments are Atlassian documents (`"type": "doc"`), as version 3 takes them.

## Keys and numbers

- A project's key is its Jira key: `MOB`, `PLAT`, `BE`.
- A project is new on every load, so its issues are numbered in the file's order and an issue's key is the one Jira gives it: the n-th issue of `MOB` is `MOB-n`. Slack and the documents quote these: `MOB-7` is the offline photo crash.
- `leadAccountId` holds `jira-account`, the account the token belongs to; the load reads its id from `GET /rest/api/3/myself`.
- A transition's `id` holds `transition-done` or `transition-in-progress`; the load puts in the id of the transition to that status. An issue with no line in `transitions.jsonl` stays in To Do.
- A version is named in an issue's `fixVersions` by its name.
- The links in `remotelinks.jsonl` name the GitHub organisation `loomhaul` and pull request numbers that the GitHub load fixes.

## What Jira does not let a script set

- **People.** A free site has at most 10 users, and the 64 people are not among them. An owner is the first line of the description, and a comment starts with its writer's name.
- **Dates.** Issues are created when loaded. A due date or a version's release date says when things happen.

## Containers

`clear` deletes the three projects for good, with `enableUndo=false`, so their keys are free for the next load.

## Set up the site once

1. Make a free Jira site, ideally under a new Atlassian account made for this: an API token acts on every site its account can reach.
2. At id.atlassian.com, Security, make an API token.
3. Put `JIRA_SITE` (the address, `https://<name>.atlassian.net`), `JIRA_EMAIL` and `JIRA_TOKEN` into the keys file.

Not checked yet: that `com.pyxis.greenhopper.jira:gh-simplified-kanban-classic` is the template name on a new site, that its issue types include Story, Task and Bug, and that a project key is free again at once after a delete without undo.
