"""Where the rules experiment lives: its runs folder, its sentences, the harness it plays on.

The moves run on the database the dataset harness made, `vasishta_dataset`: its four services are
read, and a run adds its own user, its credential and its chats. Nothing here writes elsewhere.
"""

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
DATASET = HERE.parent
RUNS = HERE / "runs"
#: The paper's sentences, each with its move and its twin once built.
RULES = HERE / "tasks" / "rules.json"
#: The paper the sentences are taken from, word for word.
PAPER = DATASET.parent / "papers" / "unix-agent" / "main.tex"

if str(DATASET) not in sys.path:
    sys.path.insert(0, str(DATASET))
