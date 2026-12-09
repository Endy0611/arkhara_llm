# អក្ខរា (Akkhara)

**Your documents. Your knowledge. Your local AI.**

Akkhara is a private, local-first document assistant. Upload PDFs, ask questions in plain language, and get answers from a
language model that runs **on your own computer** (via [Ollama](https://ollama.com)). Every answer shows its sources, and you can
open the exact PDF page with the cited passage highlighted. You can also turn your documents into a **chatbot** and put it on any
website with one line of code.

![Akkhara](frontend/public/frames/hero/desktop/frame-0140.webp)

## Features

| | |
|---|---|
| **Chat with your PDFs** | Answers stream in with `[1]` citations. Click one to see the real PDF page with the passage highlighted. |
| **Private by default** | Documents, vectors, questions and answers stay on your machine. No cloud AI, no tracking. |
| **Smart search** | Meaning search and keyword search combined, so exact terms and Khmer words are found too. |
| **Follow-up questions** | "Explain that more" works: the last few turns are remembered. |
| **Tools (optional)** | Calculator, date, document list; news and web pages only if you switch internet tools on. MCP servers supported. |
| **RAG Studio** | Build a bot from chosen documents, test it in a playground, and publish it as a chat bubble with one `<script>` tag. |
| **Accounts** | Register, sign in, forgot password. Each user only sees their own documents, chats and bots. The first account is the admin. |
| **English / ខ្មែរ** | Full interface in both languages, light and dark theme. |

## Requirements

| What | Version | Get it |
|---|---|---|
| Ollama | latest | <https://ollama.com/download> |
| Python | 3.12+ | <https://www.python.org> |
| uv (Python package manager) | latest | `pip install uv` or <https://docs.astral.sh/uv/> |
| Node.js | 22+ | <https://nodejs.org> |
| pnpm | via Corepack | `corepack enable` |

Hardware: 16 GB RAM recommended. A GPU (for example an RTX with 8 GB VRAM) makes answers much faster but is not required.

## Quick start

### 1. Get the code

```bash
git clone https://github.com/Endy0611/arkhara_llm.git
cd arkhara_llm
```

### 2. Install the AI models (once)

Start the Ollama app, then:

```bash
ollama pull qwen3:8b          # chat model (can use tools)
ollama pull embeddinggemma    # embedding model (search)
```

Smaller PC? Use `qwen3:4b` or `qwen2.5-coder:7b` instead of `qwen3:8b`. Models are never downloaded automatically.

### 3. Start the app

**Windows (PowerShell):**

```powershell
.\start.ps1
# another chat model:  $env:OLLAMA_CHAT_MODEL = "qwen2.5-coder:7b"; .\start.ps1
```

If PowerShell blocks the script, run `Set-ExecutionPolicy -Scope Process Bypass` first.

**macOS / Linux / Git Bash:**

```bash
./start.sh
# another chat model:  OLLAMA_CHAT_MODEL=qwen2.5-coder:7b ./start.sh
```

The script checks Ollama and the models, installs dependencies, prepares the database and starts two servers:

| | Address |
|---|---|
| App | <http://localhost:3000> |
| API docs | <http://localhost:8000/docs> |

The first start takes a few minutes (installing packages). Stop with **Ctrl+C** (or close the two windows on Windows).

### 4. First use

1. Open <http://localhost:3000/register> and create your account. **The first account becomes the admin.**
2. Go to **Documents** and upload a PDF (or click **Try the sample PDF** on the dashboard). Wait until it shows **Ready**.
3. Click **New Chat** and ask a question. Click a citation, then **View page** to see the source.
4. Optional: **Studio → New bot** to build a chatbot and get its embed snippet.

## Run it manually (without the start script)

```bash
# terminal 1 - backend
cd backend
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# terminal 2 - frontend
cd frontend
cp .env.example .env.local        # Windows: Copy-Item .env.example .env.local
pnpm install
pnpm dev
```

## Pages

| URL | What it is |
|---|---|
| `/` | Landing page with the scroll animation |
| `/register`, `/login`, `/forgot-password` | Accounts |
| `/dashboard` | Overview, setup checklist, system status |
| `/documents` | Upload and manage PDFs |
| `/chat` | Conversations with citations and the Retrieval Inspector |
| `/studio` | Build, test and publish chatbots |
| `/settings` | Models, tools and backups (admin), your account (everyone) |

## Put a bot on your website

In **Studio → your bot → Publish**: add your website address, create a key, publish, and copy the snippet:

```html
<script src="https://bots.example.com/public/v1/widget.js" data-bot="BOT_ID" data-key="pk_live_..." async></script>
```

The bot only answers on the websites you allow, has rate limits, and can be switched off at any time. For other websites to reach
it, the app must run on a server: see [docs/deployment.md](docs/deployment.md).

## Configuration

Defaults work out of the box. To change something, copy the template and edit the copy (never commit real `.env` files):

| File | Copy to | Main settings |
|---|---|---|
| `backend/.env.example` | `backend/.env` | `OLLAMA_CHAT_MODEL`, `OLLAMA_EMBEDDING_MODEL`, upload limits, chunking, tools, bot limits |
| `frontend/.env.example` | `frontend/.env.local` | `API_BASE_URL`, `ALLOW_REGISTRATION`, `SMTP_*` (password-reset emails), `AUTH_SECRET` (production) |

- **Password reset emails** need the `SMTP_*` settings. Without them, in development the reset link is printed in the frontend window.
- **Close sign-ups** on a public server with `ALLOW_REGISTRATION=false`.
- The chat model can also be changed in the app: **Settings** (admin).

## Docker

```bash
# AUTH_SECRET must be set (32+ random characters); the start script generates one for you:
./start.sh docker          # or:  .\start.ps1 docker
```

Ollama keeps running on your computer; the containers reach it at `host.docker.internal`.

## Deploy to a server (HTTPS)

The `deploy/` folder contains a production setup with Caddy (automatic HTTPS), the app and an optional Ollama container.

```bash
cd deploy
cp .env.prod.example .env     # fill in your domains, email and secrets
docker compose -f docker-compose.prod.yml up -d --build
```

Then open `https://<your admin domain>/register` immediately and create the admin account. Full guide: [docs/deployment.md](docs/deployment.md).

## Tests

```bash
cd backend  && uv run pytest -q && uv run ruff check .
cd frontend && pnpm test && pnpm lint && pnpm typecheck && pnpm build
cd frontend && pnpm exec playwright install chromium && pnpm e2e    # browser tests (no Ollama needed)
cd widget   && pnpm test
```

## Project structure

```
backend/    FastAPI API: documents, RAG chat, tools, bots, public widget API, Alembic migrations, tests
frontend/   Next.js app: landing page, accounts, dashboard, chat, Studio, settings, e2e tests
widget/     The embeddable chat bubble (builds to backend/app/static/widget.js)
tools/      hero-frames: renders the landing page 3D animation frames
deploy/     Production Docker Compose + Caddy
docs/       Architecture, API, decisions, deployment, testing
```

## Troubleshooting

| Problem | Fix |
|---|---|
| `uv` or `ollama` is not recognized | Install it, or add it to PATH (Windows: reopen the terminal after installing). |
| "Ollama offline" in the app | Open the Ollama app (or run `ollama serve`). |
| "Model missing" | `ollama pull <model>`, or pick an installed model in Settings. |
| Port 3000 or 8000 already in use | Close the other program, or stop the old app windows. |
| Answers are slow | Use a smaller model (`qwen3:4b`) or a GPU. |
| Scanned PDF rejected | Only PDFs with real text are supported (no OCR yet). |
| Forgot password, no email set up | Use **Forgot password?**; in development the link appears in the frontend window. |

## Privacy and security

- Everything (PDFs, vectors, chats) is stored in `backend/storage/` on your machine.
- AI runs on your local Ollama. Internet tools are off unless you switch them on.
- Passwords are handled by [Better Auth](https://www.better-auth.com); the backend only accepts requests from the frontend (internal token).
- Published bots are protected by a key, an allowed-website list and rate limits.

## Documentation

[Architecture](docs/ARCHITECTURE.md) · [API](docs/api.md) · [Deployment](docs/deployment.md) · [RAG Studio](docs/rag-studio.md) ·
[Testing](docs/testing.md) · [Decisions](docs/decisions.md)

## License

No license has been chosen yet. Add a `LICENSE` file before making the repository public.