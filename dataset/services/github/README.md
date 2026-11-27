# GitHub

The made-up company's GitHub organisation `loomhaul`: 3 private repositories whose history tells the story Slack tells, in 23 commits, 11 branches, 11 pull requests (8 merged), 5 releases and 5 review comments. Each line is one record, and its fields are the arguments of the call that makes it. The load that sends them is not written yet.

## The files

| File | Call | Fields |
|---|---|---|
| `repos.jsonl` | `POST /orgs/{org}/repos` | `org`, `name`, `description`, `private`, `has_wiki` |
| `contents.jsonl` | `PUT /repos/{owner}/{repo}/contents/{path}` | `owner`, `repo`, `path`, `message`, `branch`, `sha`, `author`, and `file` under `dataset/files/` |
| `branches.jsonl` | `POST /repos/{owner}/{repo}/git/refs` | `owner`, `repo`, `ref`, `sha` |
| `pulls.jsonl` | `POST /repos/{owner}/{repo}/pulls` | `owner`, `repo`, `title`, `head`, `base`, `body`, `draft` |
| `merges.jsonl` | `PUT /repos/{owner}/{repo}/pulls/{pull_number}/merge` | `owner`, `repo`, `pull_number`, `merge_method`, `commit_title` |
| `releases.jsonl` | `POST /repos/{owner}/{repo}/releases` | `owner`, `repo`, `tag_name`, `target_commitish`, `name`, `body`, `prerelease` |
| `reviews.jsonl` | `POST /repos/{owner}/{repo}/pulls/{pull_number}/reviews` | `owner`, `repo`, `pull_number`, `body`, `event` |

A commit's `content` is the document at `file`, encoded in base64 by the load. A commit with no `branch` goes on the default branch.

## How records point at each other

- `owner` and `org` hold the organisation's key, `loomhaul`, which is also its name on GitHub. `repo` holds a repository's key, which is its name.
- A commit's `sha`, needed to change a file that exists, holds the key of the commit that last wrote that file. A branch's `sha` and a release's `target_commitish` hold the key of a commit or of a merge: the load puts in the commit GitHub made.
- Order follows the keys: a branch is made once the commit it starts from exists, a pull request once its branch has its commits, a merge after its pull request.

## Numbers

A repository is new on every load and holds no issues, so its pull requests are numbered in the file's order: the n-th pull request of a repository is #n. Slack, Notion, Jira and the documents quote these numbers: #2 is the ETA fix, #5 the fix for migration 0412, #6 the pool alarm and #7 the geocoding timeout in `route-engine`, and #1 the CI check in `platform-tools`. A load that stops halfway is followed by `clear`, so the numbers start from 1 again.

## What GitHub does not let a script set

- **Who opened a pull request.** Every pull request and review is the token's own user, so the body starts with who it is from, and a review is a comment that starts with the reviewer's name. A pull request's author cannot approve it, so "approved" is in the comment's words.
- **Dates.** A commit carries its author's date. Pull requests, merges and releases are dated when loaded, so a release's body says when it shipped.

## Containers

`clear` deletes the three repositories.

## Set up the organisation once

1. Make a free organisation named `loomhaul`. The name was free on 21 November 2026. Under another name, the links in Jira that name it must change too.
2. Make a fine-grained token whose owner is that organisation, for all its repositories, with read and write on administration, contents, issues and pull requests.
3. Put it into the keys file as `GITHUB_TOKEN`.

GitHub allows about 80 writes a minute, so a load is about two minutes.
