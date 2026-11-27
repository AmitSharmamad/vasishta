"""Refuse a migration that drops a column the code still reads."""

import sys


def dropped(sql):
    return [line.split()[-1].rstrip(";") for line in sql.splitlines() if " DROP COLUMN " in line]


def main(paths):
    failed = [path for path in paths if dropped(open(path).read())]
    for path in failed:
        print(f"{path}: drops a column; check that no code reads it")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
