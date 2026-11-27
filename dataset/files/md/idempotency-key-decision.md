# Decision: an Idempotency-Key header on POST /v2/dispatch

Decided by: Ana Ruiz, Engineering Manager, Backend.
Owner: Diego Santos. Target release: 4.19.0.

## The problem

Clients retry `POST /v2/dispatch` when a call times out, and we sometimes dispatch the same route twice.

## The decision

- `POST /v2/dispatch` accepts an `Idempotency-Key` header.
- A key is kept for 24 hours. A retry after that is a new request in practice.
- Keys live in Postgres, in a small table with a unique index on the account and the key, so a failover keeps them.
- A repeat with the same key returns the first response.
- The same key with a different body is answered with 422, saying that the key was used for another request.

## Considered and dropped

- Keeping the keys in Redis: they would be lost on a failover.
