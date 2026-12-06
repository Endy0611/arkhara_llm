const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
const VALID = /^[A-Za-z0-9_-]{16,64}$/;
const memory = new Map<string, string>();

export function randomId(len = 24): string {
  const bytes = new Uint8Array(len);
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.getRandomValues === "function") c.getRandomValues(bytes);
  else for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  let s = "";
  for (let i = 0; i < len; i++) s += ALPHABET[bytes[i]! & 63];
  return s;
}

export function storageKey(bot: string): string {
  return "akkhara:visitor:" + bot;
}

/** A random, anonymous id kept in localStorage (memory when storage is unavailable). */
export function getVisitorId(bot: string): string {
  const key = storageKey(bot);
  try {
    const v = localStorage.getItem(key);
    if (v && VALID.test(v)) return v;
  } catch {
    /* storage blocked */
  }
  const cached = memory.get(key);
  if (cached) return cached;
  const id = randomId();
  memory.set(key, id);
  try {
    localStorage.setItem(key, id);
  } catch {
    /* keep the in-memory id */
  }
  return id;
}