#!/usr/bin/env node
/**
 * Forgotten owner password: deletes the sign-in database so /setup is available again.
 * Your documents, chats and bots are NOT touched (they live in the backend). All sign-in sessions end.
 *
 *   1. Stop the frontend server first (it keeps the database open).
 *   2. node scripts/reset-owner.mjs            (asks you to type RESET)
 *      node scripts/reset-owner.mjs --yes      (no question, for scripts)
 *   3. Start the frontend and open /setup IMMEDIATELY: until you do, anyone who can reach the site can claim it.
 *
 * Docker: docker compose -f docker-compose.prod.yml stop frontend
 *         docker compose -f docker-compose.prod.yml run --rm --no-deps frontend node scripts/reset-owner.mjs
 *         docker compose -f docker-compose.prod.yml up -d frontend
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";

const dir = path.resolve(process.env.AUTH_DATA_DIR?.trim() || ".auth-data");
const files = ["auth.db", "auth.db-wal", "auth.db-shm"].map((name) => path.join(dir, name)).filter((f) => fs.existsSync(f));

if (files.length === 0) {
  console.log(`No sign-in database in ${dir}. Nothing to reset (check AUTH_DATA_DIR).`);
  process.exit(0);
}

console.log(`This deletes the owner account and every session in ${dir}.`);
console.log("Stop the frontend server before continuing, and run /setup right after starting it again.");
if (!process.argv.includes("--yes")) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question('Type RESET to continue: ');
  rl.close();
  if (answer.trim() !== "RESET") {
    console.log("Cancelled. Nothing was changed.");
    process.exit(1);
  }
}
for (const file of files) fs.rmSync(file);
console.log("Done. Start the frontend and open /setup now to create the owner again.");