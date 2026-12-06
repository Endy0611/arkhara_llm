# Deploying អក្ខរា with RAG Studio on a server

This guide puts the Studio and your bots on a Linux server with HTTPS, so a one-line `<script>` snippet works on any
website. Design and API: [rag-studio.md](rag-studio.md).

**Status:** the compose file passes `docker compose config`. The `Caddyfile` and the first real deployment have **not** been
run yet (no Docker engine was available while writing this): treat the first deploy as a test and read the Checks section.

## 1. What you need

| Item | Notes |
|---|---|
| A server | Linux with Docker and the Compose plugin. A small bot with a 4B model runs on 4 CPU cores and 16 GB RAM (slowly); a GPU makes answers fast. |
| Two DNS names | For example `studio.example.com` (you) and `bots.example.com` (visitors). Both A/AAAA records point at the server. |
| Open ports | 80 and 443 only (HTTPS certificates are issued automatically). Do **not** open 3000, 8000 or 11434. |
| Ollama | On the server (host install), as a compose service (`--profile ollama`), or on a separate GPU machine. |

## 2. Install

```bash
git clone https://github.com/Endy0611/arkhara_llm.git && cd arkhara_llm/deploy
cp .env.prod.example .env
openssl rand -base64 48                             # -> AUTH_SECRET
openssl rand -hex 32                                # -> INTERNAL_API_TOKEN
nano .env                                           # fill in the names, email and both secrets
docker compose -f docker-compose.prod.yml up -d --build
```

If you use Ollama in the stack: add `--profile ollama` to the command, set `OLLAMA_BASE_URL=http://ollama:11434`, then pull
the models once (nothing is downloaded automatically):

```bash
docker compose -f docker-compose.prod.yml exec ollama ollama pull qwen3:4b
docker compose -f docker-compose.prod.yml exec ollama ollama pull embeddinggemma
```

**Immediately** open `https://studio.example.com/setup` and create the owner account (email + password of at least 12
characters). Until you do, anyone who reaches the site could claim it; afterwards sign-up is closed on the server and
`/setup` is gone. Then sign in, upload your PDFs and follow Studio → New bot.

## 3. How access is protected

| Layer | What it does |
|---|---|
| Sign-in (single owner) | Every page, server action and API route of the app needs the owner session (Better Auth: hashed password, httpOnly cookie, rate-limited sign-in). Only `/`, `/login` and `/setup` (until the owner exists) are public. |
| `INTERNAL_API_TOKEN` | The backend answers only callers that send the shared secret (the Next.js server); `/public/*` and `/health` are the exceptions. |
| Caddy on the public name | Proxies only `/public/*` and `/health`. Everything else is a 404. |
| `PUBLIC_HOST` gate in the backend | Even if the proxy file were wrong, a request whose `Host` is the public name can only reach `/public/*` and `/health`. |
| Bot key + allowed websites | Every public call needs the bot's key and a browser `Origin` that is on that bot's list. |
| Limits | Per visitor, per IP, per bot per day, and a cap on simultaneous answers. |
| Network | The backend and frontend publish no host ports. |

Keys are **publishable**: they sit in the page source of the site that uses the bot. They only work from the websites you allow
and are rate-limited, and you can revoke one or switch a bot off instantly (Publish tab → Disable). A script outside a browser can
forge the `Origin` header, so a bot's documents should be things you are happy for the public to read.

## 4. Variables (`deploy/.env`)

| Variable | Meaning |
|---|---|
| `ADMIN_HOST`, `PUBLIC_HOST` | The two DNS names. |
| `ACME_EMAIL` | Contact for the HTTPS certificates. |
| `AUTH_SECRET` | Signs the sign-in cookies (32+ random characters; changing it signs everyone out). The frontend refuses to start without it. |
| `INTERNAL_API_TOKEN` | Shared secret between frontend and backend. Both refuse to start in production without it. |
| `OLLAMA_BASE_URL`, `OLLAMA_CHAT_MODEL`, `OLLAMA_EMBEDDING_MODEL` | The models. Changing the embedding model means reprocessing all documents (Settings → Reprocess all). |
| `PUBLIC_RATE_LIMIT_PER_MINUTE` / `PUBLIC_IP_RATE_LIMIT_PER_MINUTE` | Questions per visitor / per IP per minute. |
| `PUBLIC_DAILY_MESSAGE_CAP` | Questions per bot per day. |
| `PUBLIC_MAX_CONCURRENT_GENERATIONS` | Answers generated at once. Extra visitors get "busy, try again" instead of waiting forever. |
| `BOT_CONVERSATION_RETENTION_DAYS` | Visitor chats older than this are deleted (0 keeps them). Tell your visitors you store their questions. |

The compose file sets the rest (`APP_ENV=production`, `ALLOWED_HOSTS`, `PUBLIC_BASE_URL`, `TRUST_PROXY_HEADERS`). API docs (`/docs`)
are off in production.

## 5. Publish a bot

1. Studio → your bot → **Knowledge**: choose documents. **Behavior** and **Appearance**: prompt, welcome message, colour.
2. **Publish**: add the websites allowed to embed it (`https://shop.example.com`; `http://localhost:3000` for local testing), create a key
   (shown once, copy it), then press **Publish**.
3. Copy the snippet into the `<body>` of those websites:

```html
<script src="https://bots.example.com/public/v1/widget.js" data-bot="BOT_ID" data-key="pk_live_..." async></script>
```

## 6. Checks after the first deploy

```bash
curl -I https://bots.example.com/health                 # 200
curl -I https://bots.example.com/api/v1/documents       # must be 404 (admin API is not on the public name)
curl -I https://studio.example.com/dashboard            # 307 to /login when signed out
curl -I https://studio.example.com/api/backup           # 401 when signed out
curl -I https://bots.example.com/public/v1/widget.js    # 200, application/javascript
```

Then open a page on an allowed website, ask a question, and check the Studio → Conversations tab.

## 7. Operating it

- **Updates:** `git pull && docker compose -f docker-compose.prod.yml up -d --build`. The database migrates itself on start.
- **Backups:** Settings → Download backup (database and PDFs; vectors are rebuilt with Reprocess all after a restore). Also back up the
  `akkhara-storage` volume if you can.
- **Logs:** `docker compose -f docker-compose.prod.yml logs -f backend`. Questions, answers and keys are never logged.
- **Restart:** rate-limit counters are in memory and reset when the backend restarts.
- **Rotate a key:** create a new key, update the snippet, revoke the old one.
- **Change your password:** Settings → Account (needs the current one; can sign out other devices). Sign-in data lives in the
  `akkhara-auth` volume, separate from your documents.
- **Forgotten password (offline reset):** this deletes the sign-in database only (documents, chats and bots stay):
  `docker compose -f docker-compose.prod.yml stop frontend`, then
  `docker compose -f docker-compose.prod.yml run --rm --no-deps frontend node scripts/reset-owner.mjs` (type `RESET`), then
  `docker compose -f docker-compose.prod.yml up -d frontend` and open `/setup` right away.
- **Widget changes:** rebuild with `pnpm --dir widget build` (the built file `backend/app/static/widget.js` is committed), then redeploy.

## 8. Limits (v1)

One server and one Ollama serve every visitor; this is meant for a handful of bots and modest traffic, not a public launch. There
is no per-visitor login, no billing and no horizontal scaling (SQLite and ChromaDB are single-process by design).