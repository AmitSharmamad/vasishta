"""The code of this folder and the dataset's harness on the path; no database, no network."""

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
for folder in (HERE, HERE.parent):
    if str(folder) not in sys.path:
        sys.path.insert(0, str(folder))
