# INC-214: route optimizer unavailable for 44 minutes

Status: draft, for review on Monday 16 November 2026 at 15:00 UTC.
Author: Lena Fischer. Incident commander: Jia Chen.

## Summary

On Tuesday 10 November 2026 the route optimizer API returned errors from 13:42 to 14:26 UTC, 44 minutes. Release 4.18.0 carried migration 0412, which built an index on the `stops` table without `CONCURRENTLY`. The build held a write lock on the table. Every database connection queued behind that lock, and the connection pool of 40 filled.

## Impact

- 312 fleets made at least one failed optimization call.
- 1,870 optimizations failed. 1,655 succeeded on the client's automatic retry after recovery. 215 never retried and were re-run by dispatchers by hand.
- Support received 27 tickets. Three customers phoned: Bramble Grocers, Kite Pharmacy and Osprey Parcel.
- No data was lost.

## Timeline (UTC, 10 November 2026)

| Time  | Event |
|-------|-------|
| 13:31 | Release 4.18.0 is deployed and migration 0412 starts |
| 13:42 | Alert fires: optimizer p95 latency above 8s |
| 13:44 | INC-214 is opened, Jia Chen is incident commander |
| 14:05 | Kofi Mensah cancels the index build |
| 14:19 | Tunde Adeyemi completes the rollback to 4.17.3 |
| 14:26 | Error rate falls under 0.5%, the impact ends |
| 14:28 | Status page is set to Monitoring |

## Cause

Migration 0412 used `CREATE INDEX` inside a transaction. On `stops`, which has 212 million rows, the build takes about 45 minutes and blocks every write for that time. Had it not been cancelled at 14:05, it would have held the lock for about 25 minutes more.

The migration passed review and ran in under a second on staging, where `stops` has 40,000 rows.

## What went well

- The alert fired 11 minutes after the deploy and the incident was open 2 minutes later.
- Cancelling the build was safe, because it ran in a transaction.
- The rollback took 14 minutes from the decision.

## What did not go well

- Nothing in review or CI knew the size of the table.
- The connection pool had no alarm, so the first signal was latency.
- The status page was the only notice customers had.

## Fix

Release 4.18.1 went out on 12 November 2026 at 10:05 UTC (PR #497). The index is now built with `CREATE INDEX CONCURRENTLY`. On production it took 23 minutes and held no write lock.

## Actions

| Action | Owner | Due |
|--------|-------|-----|
| CI check that refuses an index built without `CONCURRENTLY` on any table over 1 million rows | Sofia Marino | 20 November 2026 |
| Alarm when the connection pool passes 80% for 2 minutes (PR #501) | Tunde Adeyemi | 17 November 2026 |
| Canary step for migrations: one replica set first, then the whole fleet | Omar Farouk | 4 December 2026 |
