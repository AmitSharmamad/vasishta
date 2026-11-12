"""Where the click-log experiment lives: its own databases, its own runs folder, its embedder.

`use` must run before anything of the dataset harness is imported: the harness reads the
database's name once, at import, from DATASET_DB, and the server reads the embedder from the
environment on every load. Nothing here writes outside this folder and its own databases.
"""

import json
import os
import sys
from pathlib import Path
from uuid import UUID, uuid5

HERE = Path(__file__).resolve().parents[1]
DATASET = HERE.parent
RUNS = HERE / "runs"
#: What the model was handed at each of its calls, per run: the removal test replays from it.
SEEN = RUNS / "seen"
TASKS = HERE / "tasks"
#: The spec folder the services are installed from; read, never written.
CORPUS = Path(os.environ.get("CLICKLOG_CORPUS", "~/ai/fas-apis")).expanduser()
LISTED = json.loads((TASKS / "corpus.json").read_text())

#: One embedder per database: a memory keeps no record of the model that embedded it, so two
#: embedders in one database would compare vectors that do not belong together.
EMBEDDERS: dict[str, dict[str, str] | None] = {
    "local": None,
    "openai-small": {"url": "https://api.openai.com", "model": "text-embedding-3-small"},
    "openai-large": {"url": "https://api.openai.com", "model": "text-embedding-3-large"},
}
#: The environment name the OpenAI key is read from; the key itself is never printed or written.
OPENAI_KEY = "VASISHTA_OPENAI_KEY"
#: Every user of the experiment derives from this one, so none collides with another experiment's.
ROOT = UUID("00000000-0000-4000-8000-0000c11c1065")
#: The user that holds the seeded memories; a run's user gets a copy, vectors and all.
TEMPLATE = uuid5(ROOT, "template")

if str(DATASET) not in sys.path:
    sys.path.insert(0, str(DATASET))


def database(embedder: str) -> str:
    return "vasishta_clicklog_" + embedder.replace("-", "_")


def corpus_names() -> set[str]:
    """Every service of the experiment by name: a word equal to one scopes a search."""
    return {*LISTED["services"], *LISTED["live"], *LISTED["own"]}


def use(embedder: str) -> str:
    """Point this process at the experiment's database and embedder; the database's name back."""
    if embedder not in EMBEDDERS:
        message = f"unknown embedder {embedder}: one of {', '.join(EMBEDDERS)}"
        raise SystemExit(message)
    if "harness.config" in sys.modules:
        message = "lab.config.use must run before the dataset harness is imported"
        raise RuntimeError(message)
    name = database(embedder)
    os.environ["DATASET_DB"] = name
    # A suite of the dataset harness is another experiment's workspace; this one runs outside any.
    os.environ.pop("DATASET_SUITE", None)
    chosen = EMBEDDERS[embedder]
    if chosen is not None:
        import vasishta.config

        vasishta.config.dotenv()
        if not os.environ.get(OPENAI_KEY):
            message = f"{OPENAI_KEY} is not set: the {embedder} embedder needs it"
            raise SystemExit(message)
        os.environ["VASISHTA_EMBEDDER_URL"] = chosen["url"]
        os.environ["VASISHTA_EMBEDDER_MODEL"] = chosen["model"]
        os.environ["VASISHTA_EMBEDDER_KEY"] = os.environ[OPENAI_KEY]
        if "alike" in chosen:
            os.environ["VASISHTA_EMBEDDER_ALIKE"] = chosen["alike"]
    return name


def user_of(*parts: object) -> tuple[UUID, str]:
    """A user of its own for one run: no log of one task carries into another."""
    name = "|".join(str(part) for part in parts)
    identity = uuid5(ROOT, name)
    return identity, f"clicklog-{identity.hex[:12]}@example.test"
