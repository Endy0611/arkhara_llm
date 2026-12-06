import "server-only";

import fs from "node:fs";
import path from "node:path";

import { betterAuth, type BetterAuthOptions } from "better-auth";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { getMigrations } from "better-auth/db/migration";

import { resolveAuthConfig } from "@/lib/auth-config";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/auth-password";
import { clearFailures, failureDelayMs, recordFailure } from "@/lib/auth-throttle";

/**
 * Single-owner sign-in (decision D-31) with Better Auth: password hashing, sessions, cookies, CSRF/origin checks
 * and rate limits come from the library. Data lives in its own SQLite file (AUTH_DATA_DIR/auth.db) through
 * Node's built-in `node:sqlite`, so there is no native module to build or trace.
 */

interface SqliteStatement {
  get(...params: unknown[]): unknown;
  sourceSQL?: string;
}
interface SqliteDatabase {
  prepare(sql: string): SqliteStatement;
  exec(sql: string): void;
}
interface SqliteModule {
  DatabaseSync: new (file: string) => SqliteDatabase;
  StatementSync: { prototype: Record<string, unknown> };
}

function loadSqlite(): SqliteModule {
  // getBuiltinModule keeps the bundler away from node:sqlite (a prefix-only built-in).
  const sqlite = process.getBuiltinModule("node:sqlite") as unknown as SqliteModule;
  // Better Auth's node:sqlite dialect calls StatementSync#columns(), added in Node 22.16. On older 22.x builds this
  // shim answers the only question the dialect asks: does the statement return rows?
  if (typeof sqlite.StatementSync.prototype.columns !== "function") {
    Object.defineProperty(sqlite.StatementSync.prototype, "columns", {
      value(this: SqliteStatement) {
        const sql = this.sourceSQL ?? "";
        return /^\s*(select|pragma|with|values)\b/i.test(sql) || /\breturning\b/i.test(sql) ? [{}] : [];
      },
    });
  }
  return sqlite;
}

const SINGLE_OWNER_TRIGGER = `CREATE TRIGGER IF NOT EXISTS akkhara_single_owner BEFORE INSERT ON "user"
WHEN (SELECT COUNT(*) FROM "user") >= 1
BEGIN SELECT RAISE(ABORT, 'OWNER_EXISTS'); END;`;

const PRIVATE_PROXIES = ["127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "::1/128", "fc00::/7"];

function buildAuth(db: SqliteDatabase) {
  const config = resolveAuthConfig();
  const ownerExists = () => Boolean(db.prepare('SELECT 1 AS found FROM "user" LIMIT 1').get());
  const options = {
    appName: "Akkhara",
    database: db as never,
    secret: config.secret,
    baseURL: config.baseURL,
    trustedOrigins: config.trustedOrigins,
    telemetry: { enabled: false },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      autoSignIn: true,
      requireEmailVerification: false,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // sliding: extended at most once a day
      cookieCache: { enabled: false }, // revocation (sign out, password change) applies immediately
    },
    rateLimit: {
      enabled: true,
      storage: "memory",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 3 },
        "/change-password": { window: 60, max: 5 },
      },
    },
    advanced: {
      useSecureCookies: config.secureCookies,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
      ipAddress: { trustedProxies: PRIVATE_PROXIES },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Sign-up exists only to create the one owner; it is closed on the server once an owner exists.
        if (ctx.path.startsWith("/sign-up") && ownerExists()) {
          throw new APIError("FORBIDDEN", { message: "Sign-up is closed.", code: "SIGN_UP_CLOSED" });
        }
        if (ctx.path === "/sign-in/email") {
          const delay = failureDelayMs(throttleKey(ctx.body));
          if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email") return;
        const key = throttleKey(ctx.body);
        if (isAPIError(ctx.context.returned)) recordFailure(key);
        else clearFailures(key);
      }),
    },
  } satisfies BetterAuthOptions;
  return { auth: betterAuth(options), options, ownerExists, config };
}

function throttleKey(body: unknown): string {
  const email = (body as { email?: unknown } | null)?.email;
  return typeof email === "string" ? email.trim().toLowerCase().slice(0, 320) : "?";
}

type AuthBundle = ReturnType<typeof buildAuth>;
let ready: Promise<AuthBundle> | null = null;

async function init(): Promise<AuthBundle> {
  const dataDir = path.resolve(/* turbopackIgnore: true */ process.cwd(), resolveAuthConfig().dataDir);
  fs.mkdirSync(dataDir, { recursive: true });
  const { DatabaseSync } = loadSqlite();
  const db = new DatabaseSync(path.join(dataDir, "auth.db"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
  const bundle = buildAuth(db);
  if (bundle.config.usingDevSecret) {
    console.warn("[auth] AUTH_SECRET is not set: using a fixed development secret. Never do this in production.");
  }
  // Idempotent: creates or extends the auth tables only when they differ from the schema.
  const { runMigrations } = await getMigrations(bundle.options);
  await runMigrations();
  db.exec(SINGLE_OWNER_TRIGGER); // race-safe: two simultaneous setups cannot both insert an owner
  return bundle;
}

/** The auth instance, created (and migrated) once per server process. */
export function getAuthBundle(): Promise<AuthBundle> {
  ready ??= init().catch((error: unknown) => {
    ready = null;
    throw error;
  });
  return ready;
}

export async function getAuth() {
  return (await getAuthBundle()).auth;
}

export async function ownerExists(): Promise<boolean> {
  return (await getAuthBundle()).ownerExists();
}

export interface OwnerSession {
  userId: string;
  email: string;
}

/** Validates the session cookie against the database. Never throws: any problem means "not signed in". */
export async function sessionFromHeaders(headers: Headers): Promise<OwnerSession | null> {
  try {
    const session = await (await getAuth()).api.getSession({ headers });
    return session ? { userId: session.user.id, email: session.user.email } : null;
  } catch {
    return null;
  }
}