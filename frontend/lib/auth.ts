import "server-only";

import fs from "node:fs";
import path from "node:path";

import { betterAuth, type BetterAuthOptions } from "better-auth";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { getMigrations } from "better-auth/db/migration";

import { allowRegistration, isProductionRuntime, resolveAuthConfig, resolveMailConfig } from "@/lib/auth-config";
import { deliverAuthEmail } from "@/lib/auth-mail";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/auth-password";
import { clearFailures, failureDelayMs, recordFailure } from "@/lib/auth-throttle";

/**
 * Multi-user accounts (docs/multi-user.md, decision D-32) with Better Auth: password hashing, sessions, cookies,
 * CSRF/origin checks, password reset and rate limits come from the library. Data lives in its own SQLite file
 * (AUTH_DATA_DIR/auth.db) through Node's built-in `node:sqlite`, so there is no native module to build or trace.
 * The first account ever is `admin`, every later one is `user` (the `role` column, never settable by a client).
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

export type UserRole = "admin" | "user";

/** Race-safe: decided inside SQLite's write lock, so two simultaneous first sign-ups cannot both become admin. */
const FIRST_ADMIN_TRIGGER = `CREATE TRIGGER IF NOT EXISTS akkhara_first_admin AFTER INSERT ON "user"
WHEN NOT EXISTS (SELECT 1 FROM "user" WHERE role = 'admin' AND id <> NEW.id)
BEGIN UPDATE "user" SET role = 'admin' WHERE id = NEW.id; END;`;

/**
 * Upgrade of a single-owner database (D-31): drop the trigger that blocked a second account, keep the owner able to
 * sign in when email verification is switched on, and make the oldest account the admin when none exists. Idempotent.
 */
function upgradeAuthDatabase(db: SqliteDatabase): void {
  const legacy = db.prepare(`SELECT 1 AS found FROM sqlite_master WHERE type = 'trigger' AND name = 'akkhara_single_owner'`).get();
  if (legacy) db.exec(`DROP TRIGGER akkhara_single_owner; UPDATE "user" SET emailVerified = 1;`);
  db.exec(`UPDATE "user" SET role = 'admin'
WHERE id = (SELECT id FROM "user" ORDER BY createdAt, id LIMIT 1)
AND NOT EXISTS (SELECT 1 FROM "user" WHERE role = 'admin');`);
  db.exec(FIRST_ADMIN_TRIGGER);
}

const PRIVATE_PROXIES = ["127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "::1/128", "fc00::/7"];

function buildAuth(db: SqliteDatabase) {
  const config = resolveAuthConfig();
  const mail = resolveMailConfig();
  const userExists = () => Boolean(db.prepare('SELECT 1 AS found FROM "user" LIMIT 1').get());
  const registrationOpen = () => allowRegistration() || !userExists();
  const options = {
    appName: "Akkhara",
    database: db as never,
    secret: config.secret,
    baseURL: config.baseURL,
    trustedOrigins: config.trustedOrigins,
    telemetry: { enabled: false },
    user: {
      additionalFields: {
        role: { type: "string", required: false, defaultValue: "user", input: false },
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      autoSignIn: true,
      requireEmailVerification: mail.requireEmailVerification,
      resetPasswordTokenExpiresIn: 60 * 60, // 1 hour
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        deliverAuthEmail(mail, {
          to: user.email,
          subject: "Reset your Akkhara password",
          text: `Someone asked to reset the password of your Akkhara account.\n\nSet a new password (the link works for 1 hour):\n${url}\n\nIf this was not you, ignore this email.`,
          link: url,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: mail.requireEmailVerification,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        deliverAuthEmail(mail, {
          to: user.email,
          subject: "Confirm your Akkhara email address",
          text: `Confirm the email address of your Akkhara account:\n${url}\n\nIf you did not create an account, ignore this email.`,
          link: url,
        });
      },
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
        "/request-password-reset": { window: 60, max: 3 },
        "/reset-password": { window: 60, max: 5 },
      },
    },
    advanced: {
      useSecureCookies: config.secureCookies,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
      ipAddress: { trustedProxies: PRIVATE_PROXIES },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // ALLOW_REGISTRATION=false closes sign-up on the server (the first account can always be created).
        if (ctx.path.startsWith("/sign-up") && !registrationOpen()) {
          throw new APIError("FORBIDDEN", { message: "Registration is closed.", code: "REGISTRATION_CLOSED" });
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
  return { auth: betterAuth(options), options, registrationOpen, emailEnabled: mail.smtp !== null, config };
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
  upgradeAuthDatabase(db);
  if (!bundle.emailEnabled && isProductionRuntime()) {
    console.warn("[auth] SMTP is not configured: password reset by email is unavailable.");
  }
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

/** True while new accounts can be created (ALLOW_REGISTRATION, or no account exists yet). */
export async function registrationOpen(): Promise<boolean> {
  return (await getAuthBundle()).registrationOpen();
}

/** True when SMTP is configured (password reset and verification emails are really sent). */
export async function emailEnabled(): Promise<boolean> {
  return (await getAuthBundle()).emailEnabled;
}

export interface UserSession {
  userId: string;
  email: string;
  role: UserRole;
}

/** Validates the session cookie against the database. Never throws: any problem means "not signed in". */
export async function sessionFromHeaders(headers: Headers): Promise<UserSession | null> {
  try {
    const session = await (await getAuth()).api.getSession({ headers });
    if (!session) return null;
    const role: UserRole = (session.user as { role?: unknown }).role === "admin" ? "admin" : "user";
    return { userId: session.user.id, email: session.user.email, role };
  } catch {
    return null;
  }
}