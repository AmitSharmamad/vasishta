# Dataset

Made-up data for one made-up company, Loomhaul, which sells route planning software to delivery fleets. A script per service loads it into a real account of that service, through the service's own API. The benchmark's tasks then run against those accounts.

```
dataset/
  company/        the people every service draws from
    people.jsonl
  files/          the documents services attach, by kind
    csv/  md/
  services/
    slack/        its records, the script that loads them, and how to set it up
```

## Rules for every service

- A `.jsonl` file holds one kind of record, one per line.
- A record's fields are the arguments of the API call that makes it, under the API's own names.
- Where an argument is an id the service makes at load, the record holds our own `key` in its place. The load script puts the id in.
- A person has one `key` everywhere: the one in `company/people.jsonl`.
- Every email is on `loomhaul.example`, a reserved name that no mail can reach.
- Each service has a `check` that proves the records agree with each other before anything is sent.

## Services

| Service | State |
|---|---|
| [Slack](services/slack/README.md) | Loaded into a real workspace twice, with a clear in between, and read back through Slack's API with no difference from the records (19 November 2026). |
