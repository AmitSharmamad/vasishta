-- 0411: find an account's dispatches quickly.
CREATE INDEX CONCURRENTLY IF NOT EXISTS dispatches_account ON dispatches (account_id);
