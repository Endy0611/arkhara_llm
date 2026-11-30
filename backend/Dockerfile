# អក្ខរា backend (FastAPI). Ollama is NOT in this image; it runs on the host.
FROM python:3.12-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/app/.venv

COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /usr/local/bin/uv

WORKDIR /app

# Dependencies first for layer caching.
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --frozen --no-dev --no-install-project

COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app

RUN useradd --create-home --uid 10001 docuchat \
    && mkdir -p /app/storage \
    && chown -R docuchat:docuchat /app/storage

USER docuchat

ENV PATH="/app/.venv/bin:$PATH" \
    APP_ENV=production \
    DATABASE_URL=sqlite+aiosqlite:////app/storage/sqlite/docuchat.db \
    CHROMA_PERSIST_DIR=/app/storage/chroma \
    UPLOAD_DIR=/app/storage/uploads

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
    CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4).status == 200 else 1)"

# Migrations are applied explicitly; the app never creates tables itself.
CMD ["sh", "-c", "mkdir -p /app/storage/sqlite && alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000"]
