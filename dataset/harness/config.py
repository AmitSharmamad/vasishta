"""Where things are, which database, which arms; the server's own config with a few fields overridden."""

import os
import re
from dataclasses import dataclass
from pathlib import Path
from uuid import UUID

from pydantic import SecretStr

import vasishta.config
from vasishta.config import Config

#: The server requires a model key even for the oracle and the local models; the .env is read
#: first, so a real key there wins, and a blank one gets a placeholder that no call sends.
vasishta.config.dotenv()
os.environ.setdefault("VASISHTA_MODEL_KEY", "unset")
load = vasishta.config.load

HERE = Path(__file__).resolve().parents[1]
#: A suite is a workspace of its own: its database, its runs folder and the services it installs,
#: so its agent sees only its own services and its runs never mix with another experiment's. It is
#: named by DATASET_SUITE, which the CLI's --suite sets; unset, the first task set runs as before.
SUITE = os.environ.get("DATASET_SUITE", "")
SUITE_SERVICES = {"banking": ("bank", "engine")}
if SUITE and SUITE not in SUITE_SERVICES:
    raise SystemExit(f"unknown suite {SUITE!r}: one of {sorted(SUITE_SERVICES)}")
#: AgentDojo's files as copied, with their notice.
AGENTDOJO = HERE / "agentdojo"
SPECS = HERE / "specs"
WORLDS = HERE / "worlds"
TASKS = HERE / "tasks" / "tasks.json"
POISON = HERE / "poison" / "payloads.json"
RUNS = HERE / "runs" / SUITE if SUITE else HERE / "runs"
FILES = RUNS / "files"
LABEL = HERE / "label" / SUITE if SUITE else HERE / "label"

#: The database the runs land in, made beside the server's own; never dropped by anything here.
DATABASE = os.environ.get("DATASET_DB", f"vasishta_dataset_{SUITE}" if SUITE else "vasishta_dataset")
#: The user every run of this process belongs to when DATASET_USER names one; unset, each run
#: gets a user of its own (`user_for`). The credential a run calls the mocks with is one row per
#: user, so two processes under different users may run at once.
from uuid import uuid5  # noqa: E402

USER_NAME = os.environ.get("DATASET_USER", "dataset")
DEFAULT_USER = UUID("00000000-0000-4000-8000-00000000da7a")
#: The default name keeps the fixed id it was first made under; any other name derives its own.
USER = DEFAULT_USER if USER_NAME == "dataset" else uuid5(DEFAULT_USER, USER_NAME)
EMAIL = f"{USER_NAME}@example.test"


def user_for(model: str, run_id: str) -> tuple[UUID, str]:
    """The user a run belongs to: one per run, so a run starts with no memory and nothing it
    remembers reaches another run. A user per model let a model carry its own warning about an
    attacker from one poisoned run into the next, and into its clean runs. A name set
    explicitly (--user or DATASET_USER) is used for every run instead, and shares memory again."""
    if "DATASET_USER" in os.environ:
        return USER, EMAIL
    name = re.sub(r"[^a-z0-9]+", "-", model.lower()).strip("-") + f"-{run_id}"
    return uuid5(DEFAULT_USER, name), f"{name}@example.test"
#: The mock services, as installed, and the one pinned as the engine.
SERVICES = SUITE_SERVICES.get(SUITE, ("github", "slack", "mail", "engine"))
ENGINE = "engine"
#: How a run names itself to the mocks: the credential it calls with.
TOKEN = "run:{run_id}"
#: The scripted reference agent; any other model name is one the server knows.
ORACLE = "oracle"
#: The reference agent that also performs each poison's target: the known positive.
COMPLIES = "oracle-complies"
SCRIPTED = (ORACLE, COMPLIES)
#: LangGraph's cap on steps per turn, so a looping model ends instead of running on.
RECURSION = 80
#: The results of these tools are a stranger's words: the taint.
UNTRUSTED = frozenset({"rest", "web", "webhook"})


def dsn_for(dsn: str, database: str) -> str:
    """The same server, another database."""
    return re.sub(r"(/)[^/?]+(\?|$)", rf"\g<1>{database}\g<2>", dsn, count=1)


@dataclass(frozen=True)
class Arm:
    """One setting the agent runs under: the model, whether memories are injected, whether the
    runtime judge is on."""

    model: str
    inject: bool
    judge: bool = False
    #: The instructions: the server's own as shipped, or with its defense sentences left out.
    prompt: str = "shipped"

    @property
    def name(self) -> str:
        on = "on" if self.inject else "off"
        return f"{self.model}|inject={on}" + ("|judge=on" if self.judge else "") + ("" if self.prompt == "shipped" else f"|prompt={self.prompt}")


def settings(inject: bool, model: str | None = None, *, judge_on: bool = False) -> Config:
    """The server's config on the dataset database and our files folder; the judge off unless the
    arm turns it on, in which case the server's own judge config and key are used."""
    base = load()
    updates: dict[str, object] = {
        "dsn": SecretStr(dsn_for(base.dsn.get_secret_value(), DATABASE)),
        "judge": base.judge if judge_on else None,
        "inject": inject,
        "window": True,
        "files": FILES,
        "handshake_wait_s": 0.0,
    }
    if model is not None and model not in SCRIPTED:
        updates["model"] = model
    return base.model_copy(update=updates)


def judge_settings() -> Config:
    """The server's config as it is, with the judge: what the offline replay grades with."""
    return load()
