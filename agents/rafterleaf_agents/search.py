"""Document search over PostgreSQL: full-text plus pgvector, current revisions only."""

from __future__ import annotations

import asyncio
import hashlib
import math
import os
import re
from collections.abc import Sequence
from typing import Any, Protocol

import httpx
import psycopg
from pgvector import Vector
from pgvector.psycopg import register_vector

from .records import Project, clause_evidence, load_projects, revisions, usable_revisions
from .settings import EMBEDDER, OLLAMA_URL, data_files

TEST_EMBEDDER = "test-hash"
# Measured with all-minilm: relevant clauses score 0.53 or more, unrelated questions below 0.49.
MIN_SIMILARITY = 0.5
RRF_OFFSET = 60


class SearchUnavailable(Exception):
    """The index is missing, was built with another embedding model, or cannot be reached."""


class Embedder(Protocol):
    name: str

    def embed(self, texts: Sequence[str]) -> list[list[float]]: ...


class OllamaEmbedder:
    def __init__(self, name: str) -> None:
        self.name = name

    def embed(self, texts: Sequence[str]) -> list[list[float]]:
        body = {"model": self.name, "input": list(texts), "truncate": False}
        with httpx.Client(trust_env=False, timeout=60) as client:
            response = client.post(f"{OLLAMA_URL}/api/embed", json=body)
        response.raise_for_status()
        vectors: list[list[float]] = response.json()["embeddings"]
        return vectors


class HashEmbedder:
    """Repeatable word-hash vectors for tests without a model. Not a semantic model."""

    name = TEST_EMBEDDER

    def embed(self, texts: Sequence[str]) -> list[list[float]]:
        return [self._one(t) for t in texts]

    @staticmethod
    def _one(text: str) -> list[float]:
        vector = [0.0] * 64
        for word in re.findall(r"[a-z]{3,}", text.lower()):
            vector[hashlib.sha256(word.encode()).digest()[0] % 64] += 1.0
        size = math.sqrt(sum(v * v for v in vector)) or 1.0
        return [v / size for v in vector]


def embedder_from_environment() -> Embedder:
    name = os.environ.get(EMBEDDER, "all-minilm:22m")
    return HashEmbedder() if name == TEST_EMBEDDER else OllamaEmbedder(name)


def connect() -> psycopg.Connection[tuple[Any, ...]]:
    return psycopg.connect("", connect_timeout=5, options="-c statement_timeout=5000")


def build_index(projects: Sequence[Project], embedder: Embedder) -> int:
    """Rebuild the index in one transaction. Running it twice gives the same rows."""
    rows = []
    for project in projects:
        for document_id in dict.fromkeys(d["documentId"] for d in project.documents):
            for revision in revisions(project, document_id):
                for clause in revision.document["clauses"]:
                    item = clause_evidence(revision, clause)
                    body = f"{item['fields']['title']}. {item['fields']['text']}"
                    rows.append((project.id, item["source"], revision.id, document_id, body))
    vectors = embedder.embed([r[4] for r in rows])
    size = len(vectors[0])
    if any(len(v) != size for v in vectors):
        raise SearchUnavailable("The embedding model returned mixed vector sizes.")
    with connect() as db:
        db.execute("CREATE EXTENSION IF NOT EXISTS vector")
        register_vector(db)
        db.execute("DROP TABLE IF EXISTS clauses, index_info")
        db.execute("CREATE TABLE index_info (embedder text NOT NULL)")
        db.execute("INSERT INTO index_info VALUES (%s)", (embedder.name,))
        db.execute(
            "CREATE TABLE clauses ("
            " project text NOT NULL, source text NOT NULL, revision text NOT NULL,"
            " document_id text NOT NULL, body text NOT NULL,"
            " words tsvector GENERATED ALWAYS AS (to_tsvector('english', body)) STORED,"
            f" embedding vector({int(size)}) NOT NULL,"
            " PRIMARY KEY (project, source))"
        )
        with db.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO clauses (project, source, revision, document_id, body, embedding)"
                " VALUES (%s, %s, %s, %s, %s, %s)",
                [(*row, Vector(v)) for row, v in zip(rows, vectors, strict=True)],
            )
    return len(rows)


# The project and revision filter runs before either ranking.
SEARCH = """
WITH allowed AS MATERIALIZED (
  SELECT source, words, embedding FROM clauses
  WHERE project = %(project)s AND revision = ANY(%(revisions)s)
), query AS (
  SELECT replace(plainto_tsquery('english', %(text)s)::text, '&', '|')::tsquery AS words
), keyword AS (
  SELECT source, row_number() OVER (ORDER BY ts_rank(a.words, q.words) DESC, source) AS rank
  FROM allowed a, query q WHERE a.words @@ q.words
), nearest AS (
  SELECT source, 1 - (embedding <=> %(vector)s) AS similarity,
    row_number() OVER (ORDER BY embedding <=> %(vector)s, source) AS rank
  FROM allowed
)
SELECT source, k.rank, n.rank, n.similarity,
  coalesce(1.0 / (%(offset)s + k.rank), 0) + 1.0 / (%(offset)s + n.rank) AS score
FROM nearest n LEFT JOIN keyword k USING (source)
WHERE n.similarity >= %(floor)s
ORDER BY score DESC, source LIMIT %(limit)s
"""


def search(project: Project, embedder: Embedder, text: str, limit: int) -> list[dict[str, Any]]:
    """Return ranked source keys with the keyword and vector rank that produced them."""
    allowed = [r.id for r in usable_revisions(project)]
    try:
        vector = Vector(embedder.embed([text])[0])
        with connect() as db:
            register_vector(db)
            built_with = db.execute("SELECT embedder FROM index_info").fetchone()
            if built_with != (embedder.name,):
                raise SearchUnavailable("The index was built with another embedding model.")
            rows = db.execute(
                SEARCH,
                {
                    "project": project.id,
                    "revisions": allowed,
                    "text": text,
                    "vector": vector,
                    "offset": RRF_OFFSET,
                    "floor": MIN_SIMILARITY,
                    "limit": limit,
                },
            ).fetchall()
    except (psycopg.Error, httpx.HTTPError) as error:
        raise SearchUnavailable("Document search is not reachable.") from error
    return [
        {
            "source": source,
            "keywordRank": keyword_rank,
            "vectorRank": vector_rank,
            "similarity": round(float(similarity), 4),
        }
        for source, keyword_rank, vector_rank, similarity, _ in rows
    ]


async def search_async(
    project: Project, embedder: Embedder, text: str, limit: int
) -> list[dict[str, Any]]:
    return await asyncio.to_thread(search, project, embedder, text, limit)


def main() -> None:
    count = build_index(list(load_projects(data_files()).values()), embedder_from_environment())
    print(f"Indexed {count} clauses.")


if __name__ == "__main__":
    main()
