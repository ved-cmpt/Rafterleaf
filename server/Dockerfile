# Build from the repository root: docker build -f server/Dockerfile -t rafterleaf-api .
FROM python:3.12-slim@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76 AS build
RUN pip install --no-cache-dir uv==0.13.7
WORKDIR /app/server
COPY server/pyproject.toml server/uv.lock server/.python-version ./
RUN uv sync --locked --no-default-groups --compile-bytecode --python /usr/local/bin/python

FROM python:3.12-slim@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76
RUN useradd --uid 10001 --no-create-home app
WORKDIR /app/server
COPY --from=build /app/server/.venv .venv
COPY server/alembic.ini ./
COPY server/migrations migrations
COPY server/rafterleaf_api rafterleaf_api
# Only the public sample records. The test-only file must never be in the image.
COPY data/seed.json /app/data/seed.json
ENV PATH=/app/server/.venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PORT=8020
USER app
EXPOSE 8020
CMD ["python", "-m", "rafterleaf_api.start"]
