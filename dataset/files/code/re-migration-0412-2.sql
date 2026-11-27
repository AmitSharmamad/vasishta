-- 0412: the stops of an account by planned time, for the batching endpoint.
-- Built concurrently: on stops, a plain build holds a write lock for about 45 minutes.
CREATE INDEX CONCURRENTLY IF NOT EXISTS stops_account_planned ON stops (account_id, planned_at);
