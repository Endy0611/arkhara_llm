"""End-to-end test server. FOR END-TO-END TESTS ONLY, never run it for real use.

Starts the real FastAPI app on a throw-away storage directory with a FAKE Ollama (no model is called, so
answers are canned text). Playwright or any browser test points the frontend's API_BASE_URL at it.

    E2E_STORAGE_DIR=<empty temp dir> uv run python scripts/e2e_server.py

Environment:
    E2E_STORAGE_DIR       required; sqlite, chroma and uploads live inside it
    E2E_PORT              default 8011
    E2E_FRONTEND_ORIGIN   default http://localhost:3100 (the origin allowed by CORS and the origin guard)
    E2E_PUBLIC_BASE_URL   default http://127.0.0.1:8011 (PUBLIC_BASE_URL: makes the Studio embed snippet available)
    E2E_INTERNAL_TOKEN    optional; when set the API requires it in X-Internal-Token (INTERNAL_API_TOKEN)
"""

import os
import sys
from pathlib import Path
from urllib.parse import urlparse

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:  # lets `from tests.conftest import ...` work when run as a script
    sys.path.insert(0, str(BACKEND_DIR))

import uvicorn  # noqa: E402

from app.config.dependencies import get_ollama_service  # noqa: E402
from app.config.settings import Settings  # noqa: E402
from app.main import create_app  # noqa: E402
from tests.conftest import FakeOllama, run_migrations  # noqa: E402

HOST = "127.0.0.1"
DEFAULT_PORT = 8011
DEFAULT_FRONTEND_ORIGIN = "http://localhost:3100"
DEFAULT_PUBLIC_BASE_URL = "http://127.0.0.1:8011"


def build_e2e_settings(
    storage_dir: Path,
    frontend_origin: str,
    public_base_url: str = DEFAULT_PUBLIC_BASE_URL,
    internal_api_token: str = "",
) -> Settings:
    hosts = ["localhost", "127.0.0.1", "[::1]"]
    frontend_host = urlparse(frontend_origin).hostname
    if frontend_host and frontend_host not in hosts:
        hosts.append(frontend_host)
    return Settings(
        _env_file=None,  # never read backend/.env: this server must not depend on a developer's setup
        app_env="test",
        database_url=f"sqlite+aiosqlite:///{(storage_dir / 'sqlite' / 'e2e.db').as_posix()}",
        chroma_persist_dir=str(storage_dir / "chroma"),
        upload_dir=str(storage_dir / "uploads"),
        mcp_config_path=str(storage_dir / "mcp_servers.json"),  # absent on purpose: no MCP servers in e2e
        ollama_base_url="http://ollama.invalid:11434",
        ollama_chat_model="qwen3:8b",
        ollama_embedding_model="embeddinggemma",
        cors_origins=frontend_origin,
        allowed_hosts=",".join(hosts),
        public_base_url=public_base_url,
        internal_api_token=internal_api_token,
    )  # type: ignore[arg-type]


def main() -> None:
    raw_dir = os.environ.get("E2E_STORAGE_DIR")
    if not raw_dir:
        sys.exit("E2E_STORAGE_DIR is required (use a temporary directory).")
    storage_dir = Path(raw_dir).resolve()
    storage_dir.mkdir(parents=True, exist_ok=True)
    port = int(os.environ.get("E2E_PORT", DEFAULT_PORT))
    origin = os.environ.get("E2E_FRONTEND_ORIGIN", DEFAULT_FRONTEND_ORIGIN)
    public_base_url = os.environ.get("E2E_PUBLIC_BASE_URL", DEFAULT_PUBLIC_BASE_URL)

    token = os.environ.get("E2E_INTERNAL_TOKEN", "")
    settings = build_e2e_settings(storage_dir, origin, public_base_url, token)
    run_migrations(settings)
    fake = FakeOllama()
    fake.tool_capable = False
    app = create_app(settings)
    app.dependency_overrides[get_ollama_service] = lambda: fake
    uvicorn.run(app, host=HOST, port=port, log_level="warning")


if __name__ == "__main__":
    main()
