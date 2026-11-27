"""No migration builds an index inside a transaction."""

from pathlib import Path

MIGRATIONS = Path(__file__).parent.parent / "migrations"


def test_every_index_is_built_concurrently():
    for migration in sorted(MIGRATIONS.glob("*.sql")):
        for line in migration.read_text().splitlines():
            if line.startswith("CREATE INDEX"):
                assert "CONCURRENTLY" in line, migration.name
