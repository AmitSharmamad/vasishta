# On-call handoff: week from Monday 16 November 2026

From: Jia Chen. To: Tunde Adeyemi.

- Primary: Tunde Adeyemi, from Monday 16 November at 09:00 UTC.
- Secondary: Arjun Patel. On Wednesday 18 November Arjun is travelling and lands at 14:00 UTC; Sofia Marino covers secondary until then.

Nothing is on fire.

## Open items

1. INC-214 postmortem review, Monday 16 November at 15:00 UTC.
2. Pool alarms for `dispatch-api`, `billing-sync` and `notification-worker`, the same 80% for 2 minutes as on `route-engine`. Tunde, this week.
3. The CI check for unsafe index builds, PR #1 in `platform-tools`, must ship before Friday 20 November, the date given in the postmortem. Sofia.
4. Kubernetes upgrade from 1.33 to 1.34 on Saturday 21 November at 06:00 UTC, 2 hour window, three node pools one at a time, the optimizer pool last. Sofia owns it, Jia is second. Post in #incidents at the start and at the end.
5. Snapshots of the 37 unattached volumes are kept until 11 December, then removed. Arjun.

## Known noise

- Staging is slow while the batching endpoint's load test runs: 600 requests a second for two hours, until 16:00 UTC. It is not broken.
