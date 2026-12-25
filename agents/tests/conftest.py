from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path

import pytest

from rafterleaf_agents import search
from rafterleaf_agents.records import REPO, SEED, Project, load_projects
from rafterleaf_agents.settings import DATA, EMBEDDER, Session

TEST_ONLY = REPO / "data" / "test_only.json"
COORDINATOR = Session("CY", "cy-alex")


@pytest.fixture(scope="session", autouse=True)
def both_projects() -> Iterator[None]:
    """Every process under test sees both projects, so isolation is really exercised."""
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv(DATA, os.pathsep.join(map(str, [SEED, TEST_ONLY])))
        patch.setenv(EMBEDDER, search.TEST_EMBEDDER)
        yield


@pytest.fixture(scope="session")
def projects(both_projects: None) -> dict[str, Project]:
    return load_projects([SEED, TEST_ONLY])


@pytest.fixture
def cedar(projects: dict[str, Project]) -> Project:
    return projects["CY"]


@pytest.fixture(scope="session")
def index(projects: dict[str, Project]) -> None:
    """Build the real index, or skip when no database is configured on this machine."""
    if "PGHOST" not in os.environ:
        pytest.skip("PGHOST is not set")
    search.build_index(list(projects.values()), search.HashEmbedder())


@pytest.fixture
def seed_only(monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setenv(DATA, str(SEED))
    return SEED
