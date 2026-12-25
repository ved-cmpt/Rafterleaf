"""Process settings read from the environment.

Child processes get an explicit list of variables, so nothing else leaks into them.
Database settings use the standard PG* variables that libpq reads by itself.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path

from .records import SEED, Project, load_projects

PROJECT = "RAFTERLEAF_PROJECT"
CALLER = "RAFTERLEAF_CALLER"
DATA = "RAFTERLEAF_DATA"
EMBEDDER = "RAFTERLEAF_EMBEDDER"
GRANT_KEY = "RAFTERLEAF_GRANT_KEY"
A2A_PORT = "RAFTERLEAF_A2A_PORT"
A2A_DELAY = "RAFTERLEAF_A2A_TEST_DELAY_SECONDS"

DATABASE = ("PGHOST", "PGPORT", "PGUSER", "PGPASSWORD", "PGDATABASE")
SYSTEM = ("PATH", "SYSTEMROOT", "TEMP", "TMP", "HOME", "USERPROFILE", "LANG")

LOOPBACK = "127.0.0.1"
OLLAMA_URL = f"http://{LOOPBACK}:11434"
DEFAULT_A2A_PORT = 8021

MODELS: dict[str, str] = json.loads(
    (Path(__file__).parent / "models.json").read_text(encoding="utf-8")
)


class AccessRefused(Exception):
    """The session has no project, or the caller is not a member of it."""


@dataclass(frozen=True)
class Session:
    """Who is asking and for which project. Fixed when a process starts."""

    project: str
    caller: str


def data_files() -> list[Path]:
    value = os.environ.get(DATA)
    return [Path(p) for p in value.split(os.pathsep)] if value else [SEED]


def child_environment(*names: str, **values: str) -> dict[str, str]:
    env = {n: os.environ[n] for n in (*SYSTEM, *names) if n in os.environ}
    return env | values


def bound_project() -> Project:
    """The project this process may read, or a refusal."""
    project_id, caller = os.environ.get(PROJECT), os.environ.get(CALLER)
    if not project_id or not caller:
        raise AccessRefused("No project is bound to this session.")
    project = load_projects(data_files()).get(project_id)
    if project is None or caller not in project.people:
        raise AccessRefused("The caller has no access to this project.")
    return project
