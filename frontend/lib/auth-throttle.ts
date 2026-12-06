/** Small growing delay after repeated failed sign-ins (on top of the library's rate limit). In memory per process. */

const WINDOW_MS = 15 * 60 * 1000;
const FREE_FAILURES = 3;
const MAX_DELAY_MS = 5000;
const MAX_KEYS = 1000;

const failures = new Map<string, { count: number; first: number }>();

function current(key: string, now: number) {
  const entry = failures.get(key);
  if (entry && now - entry.first > WINDOW_MS) {
    failures.delete(key);
    return undefined;
  }
  return entry;
}

export function failureDelayMs(key: string, now = Date.now()): number {
  const count = current(key, now)?.count ?? 0;
  if (count < FREE_FAILURES) return 0;
  return Math.min(MAX_DELAY_MS, 500 * 2 ** (count - FREE_FAILURES));
}

export function recordFailure(key: string, now = Date.now()): void {
  const entry = current(key, now);
  if (entry) entry.count++;
  else {
    if (failures.size >= MAX_KEYS) failures.delete(failures.keys().next().value as string);
    failures.set(key, { count: 1, first: now });
  }
}

export function clearFailures(key: string): void {
  failures.delete(key);
}