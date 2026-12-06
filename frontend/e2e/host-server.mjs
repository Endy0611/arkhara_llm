// A pretend customer website for end-to-end tests. It serves one page on two ports:
//   3200 = an origin the bot allows, 3201 = an origin it does not.
// The page contains the exact <script> tag a customer would paste (built from validated query values).
import http from "node:http";

const BOT = /^[A-Za-z0-9_-]{1,64}$/;
const KEY = /^pk_live_[A-Za-z0-9_-]{20,80}$/;
const SRC = /^http:\/\/(127\.0\.0\.1|localhost):\d+\/public\/v1\/widget\.js$/;

function page(url) {
  const q = new URL(url, "http://x").searchParams;
  const src = q.get("src") ?? "";
  const bot = q.get("bot") ?? "";
  const key = q.get("key") ?? "";
  const snippet = SRC.test(src) && BOT.test(bot) && KEY.test(key)
    ? `<script src="${src}" data-bot="${bot}" data-key="${key}" async></script>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Acme Shop</title></head>
<body><main><h1>Acme Shop</h1><p>A pretend customer website that embeds the chat bubble.</p></main>${snippet}</body></html>`;
}

for (const port of [3200, 3201]) {
  http
    .createServer((req, res) => {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(page(req.url ?? "/"));
    })
    .listen(port, "127.0.0.1", () => console.log(`host page on http://localhost:${port}`));
}