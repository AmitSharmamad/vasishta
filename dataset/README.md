# Dataset

Made-up data for one made-up company, Loomhaul, which sells route planning software to delivery fleets. A script per service loads it into a real account of that service, through the service's own API. The benchmark's tasks then run against those accounts.

```
dataset/
  company/        the people and companies every service draws from
    people.jsonl      Loomhaul's 64 people
    companies.jsonl   its customers, prospects, vendor and auditors
    contacts.jsonl    the people at those companies
  files/          the documents services hold, by kind
    csv/  md/  code/
  services/
    slack/  notion/  google/  github/  jira/  hubspot/
```

## Rules for every service

- A `.jsonl` file holds one kind of record, one per line.
- A record's fields are the arguments of the API call that makes it, under the API's own names.
- Where an argument is an id the service makes at load, the record holds our own `key` in its place. The load script puts the id in.
- A person or a company has one `key` everywhere: the one in `company/`.
- Every email is on a name under `.example`, which no mail can reach: `loomhaul.example` for the company's people, and each other company's own domain in `company/companies.jsonl`.
- A number a service makes (a pull request's, an issue's) is fixed by the load's order in a new container, and every other service quotes that number.
- The company's day is Friday 13 November 2026: what is dated earlier has happened, what is dated later has not.
- Each service has a `check` that proves the records agree with each other before anything is sent.

## Services

| Service | State |
|---|---|
| [Slack](services/slack/README.md) | Loaded into a real workspace twice, with a clear in between, and read back through Slack's API with no difference from the records (19 November 2026). On 21 November 12 messages changed, to quote the numbers GitHub and Jira make, and one date: the workspace must be loaded again before the next run. |
| [Notion](services/notion/README.md) | Records written on 21 November 2026 and checked against each other by a script kept outside the repo. No `check` and no load yet. |
| [Google](services/google/README.md) | Records written on 21 November 2026 for Calendar, Gmail, Drive and Sheets, and checked against each other by a script kept outside the repo. No `check` and no load yet. |
| [GitHub](services/github/README.md) | Records written on 21 November 2026 and checked against each other by a script kept outside the repo. No `check` and no load yet. |
| [Jira](services/jira/README.md) | Records written on 21 November 2026 and checked against each other by a script kept outside the repo. No `check` and no load yet. |
| [HubSpot](services/hubspot/README.md) | Records written on 21 November 2026 and checked against each other by a script kept outside the repo. No `check` and no load yet. |
