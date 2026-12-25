"""Prompts kept in Git. The manifest records each digest, so an edit cannot go unnoticed."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

FOLDER = Path(__file__).parent / "prompts"


@dataclass(frozen=True)
class Prompt:
    name: str
    version: str
    text: str
    digest: str


def load_prompt(name: str, version: str) -> Prompt:
    manifest = json.loads((FOLDER / "manifest.json").read_text(encoding="utf-8"))
    text = (FOLDER / f"{name}-{version}.txt").read_text(encoding="utf-8")
    digest = "sha256:" + hashlib.sha256(text.encode()).hexdigest()
    if manifest[f"{name}-{version}"]["digest"] != digest:
        raise ValueError(f"Prompt {name}-{version} does not match its recorded digest.")
    return Prompt(name, version, text.strip(), digest)
