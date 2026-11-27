# platform-tools

Checks and tools the Platform team runs in CI.

- `ci/check_migrations.py`: refuses a migration that drops a column the code still reads.
