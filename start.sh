#!/usr/bin/env bash
# អក្ខរា launcher (run from Git Bash).
#   ./start.sh          -> local mode: backend + frontend on this PC
#   ./start.sh docker   -> Docker mode: docker compose up --build
# Ollama runs on the host in both modes. Override models with env vars, e.g.
#   OLLAMA_CHAT_MODEL=qwen2.5-coder:7b ./start.sh
set -euo pipefail

CHAT_MODEL="${OLLAMA_CHAT_MODEL:-qwen3:8b}"
EMBED_MODEL="${OLLAMA_EMBEDDING_MODEL:-embeddinggemma}"
ROOT="$(cd "$(dirname "$0")" && pwd)"
MODE="${1:-local}"

# 1. Ollama must be running with both models installed (never pulled automatically).
if ! command -v ollama >/dev/null 2>&1; then
  echo "ollama not found. Start the Ollama app or add it to PATH." >&2
  exit 1
fi
if ! models="$(ollama list 2>/dev/null)"; then
  echo "Ollama is not running. Open the Ollama app from the Start menu." >&2
  exit 1
fi
for m in "$CHAT_MODEL" "$EMBED_MODEL"; do
  if ! grep -q "^${m}[: ]" <<<"$models"; then
    echo "Model '$m' is not installed. Run: ollama pull $m" >&2
    exit 1
  fi
done
echo "Ollama OK: chat=$CHAT_MODEL  embedding=$EMBED_MODEL"

# 2a. Docker mode
if [ "$MODE" = "docker" ]; then
  cd "$ROOT"
  # The frontend image needs a sign-in secret; kept in this process only (put AUTH_SECRET in .env to keep sessions).
  AUTH_SECRET="${AUTH_SECRET:-$(openssl rand -base64 48 2>/dev/null || head -c 48 /dev/urandom | base64)}" \
  OLLAMA_CHAT_MODEL="$CHAT_MODEL" OLLAMA_EMBEDDING_MODEL="$EMBED_MODEL" \
    docker compose up --build
  exit 0
fi

if [ "$MODE" != "local" ]; then
  echo "Usage: ./start.sh [local|docker]" >&2
  exit 1
fi

# 2b. Local mode
cd "$ROOT/backend"
uv sync
uv run alembic upgrade head
OLLAMA_CHAT_MODEL="$CHAT_MODEL" OLLAMA_EMBEDDING_MODEL="$EMBED_MODEL" \
  uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000 &
BACKEND_PID=$!
trap 'echo "Stopping backend..."; kill "$BACKEND_PID" 2>/dev/null || true' EXIT INT TERM

cd "$ROOT/frontend"
[ -f .env.local ] || cp .env.example .env.local
pnpm install
echo ""
echo "App:      http://localhost:3000  (first visit: create your account at /register - the first account is the admin)"
echo "API docs: http://localhost:8000/docs"
echo "Press Ctrl+C to stop both."
pnpm dev
