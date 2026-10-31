"""Run the rules over src, tests and lint; exit non-zero on the first file that breaks one."""

import sys
from pathlib import Path

from lint.rules import check_tree

ROOTS = ("src", "tests", "lint")


def main() -> int:
    findings = [finding for root in ROOTS for finding in check_tree(Path(root))]
    for finding in findings:
        sys.stdout.write(f"{finding.path}:{finding.line}: {finding.rule}\n")
    return 1 if findings else 0


if __name__ == "__main__":
    sys.exit(main())
