"""Refuse an index built without CONCURRENTLY on a table over 1 million rows."""

import csv
import sys

#: Tables at or over this many rows must be indexed concurrently.
LIMIT = 1_000_000


def sizes(path):
    with open(path) as file:
        return {row["table"]: int(row["rows"]) for row in csv.DictReader(file)}


def main(snapshot, paths):
    rows = sizes(snapshot)
    failed = []
    for path in paths:
        for line in open(path).read().splitlines():
            if line.startswith("CREATE INDEX") and "CONCURRENTLY" not in line:
                table = line.split(" ON ")[1].split()[0]
                if rows.get(table, 0) >= LIMIT:
                    failed.append(f"{path}: index on {table} ({rows[table]:,} rows) needs CONCURRENTLY")
    for message in failed:
        print(message)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2:]))
