// Bundles src/index.ts into ONE minified IIFE served by the backend.
import { build, context } from "esbuild";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";

const outfile = fileURLToPath(new URL("../backend/app/static/widget.js", import.meta.url));
const options = {
  entryPoints: ["src/index.ts"],
  bundle: true,
  minify: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  legalComments: "none",
  outfile,
  logLevel: "info",
};

if (process.argv.includes("--watch")) {
  const ctx = await context(options);
  await ctx.watch();
  console.log("watching src/ -> " + outfile);
} else {
  await build(options);
  const buf = readFileSync(outfile);
  console.log(`widget.js: ${buf.length} bytes, ${gzipSync(buf, { level: 9 }).length} bytes gzip`);
}