-- 0412: the stops of an account by planned time, for the batching endpoint.
CREATE INDEX stops_account_planned ON stops (account_id, planned_at);
