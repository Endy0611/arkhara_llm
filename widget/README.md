# Akkhara widget

The embeddable chat bubble for RAG Studio. Vanilla TypeScript, no runtime dependencies, Shadow DOM, built by esbuild into one
minified IIFE: `backend/app/static/widget.js` (served by the backend as `/public/v1/widget.js`). Budget: under 40 KB gzip
(currently about 11 KB). Contract: `docs/rag-studio.md` sections 1, 5 and 6.

## Build and test

```bash
cd widget
pnpm install
pnpm build        # writes ../backend/app/static/widget.js
pnpm dev          # same, in watch mode
pnpm test         # vitest + jsdom (includes the XSS and forbidden-API checks)
pnpm typecheck
pnpm check-size   # fails above 40 KB gzip
```

Run `pnpm build` before `pnpm test` so the tests that inspect the built file run too (they are skipped when it is missing).

## The snippet

```html
<script src="https://bots.example.com/public/v1/widget.js" data-bot="BOT_ID" data-key="pk_live_..." async></script>
```

| Attribute | Required | Meaning |
|---|---|---|
| `data-bot` | yes | Bot id (`[A-Za-z0-9_-]`, up to 64 characters). |
| `data-key` | yes | Publishable key of the bot (`pk_live_...`). Public by design; the allowed-websites list and rate limits protect the bot. |
| `data-base` | no | Backend base URL, `http(s)` only. Default: the origin of the script's `src`. |

The widget mounts once, after `DOMContentLoaded`. It sends no cookies (`credentials: "omit"`) and stores only an anonymous
visitor id in `localStorage` under `akkhara:visitor:{bot}` (memory fallback when storage is blocked).

## Global API

```js
window.AkkharaChat.open();     // open the panel (queued until the config has loaded)
window.AkkharaChat.close();
window.AkkharaChat.destroy();  // removes the widget, aborts requests; methods become no-ops
```

## Behaviour notes

- Calls `GET {base}/public/v1/bots/{bot}/config`, `GET .../history?visitor_id=` (first open) and streams
  `POST .../chat` (SSE over `fetch`), all with the `X-Bot-Key` header.
- Language: the bot's `language` setting, or for `auto` the page's `<html lang>` and then `navigator.language`. English and Khmer.
- Theme: `primary_color` (`#rrggbb`, else `#3b9ad9`), `position`, `title`, `launcher_label`. Text colours are computed for contrast;
  light or dark follows `prefers-color-scheme`.
- Errors: network failure shows a retry hint; 429 shows the `Retry-After` wait; `BOT_BUSY` asks to try again; a wrong key, a
  forbidden origin or an unavailable bot disables the chat (the bubble stays). Server messages are never shown.
- Security: model text is rendered by building DOM nodes (no `innerHTML`); links are `http(s)` only with
  `rel="noopener noreferrer"`; images are not rendered. `test/security.test.ts` greps the sources and the bundle for forbidden APIs.
- If the site has a strict Content-Security-Policy it must allow `connect-src` to the backend host and `script-src` for the widget file.

## Manual test

Open `widget/test-page/index.html` through a local web server (see the instructions on the page). It injects the same script
tag a customer would paste, has buttons for the global API, and supports `?lang=km&base=...&bot=...&key=...`.