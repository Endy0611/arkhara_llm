// Fails when the built widget exceeds the gzip budget (40 KB).
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { readFileSync, existsSync } from "node:fs";

const LIMIT = 40 * 1024;
const file = fileURLToPath(new URL("../backend/app/static/widget.js", import.meta.url));
if (!existsSync(file)) {
  console.error("widget.js not found. Run `pnpm build` first.");
  process.exit(1);
}
const buf = readFileSync(file);
const gz = gzipSync(buf, { level: 9 }).length;
console.log(`widget.js: ${buf.length} bytes raw, ${gz} bytes gzip (limit ${LIMIT})`);
if (gz > LIMIT) {
  console.error("Over budget.");
  process.exit(1);
}