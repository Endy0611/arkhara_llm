/** Environment for sign-in (docs/production.md section 4). Pure, so it can be unit tested. */

export const MIN_SECRET_LENGTH = 32;
export const DEV_SECRET = "akkhara-development-only-secret-never-use-this-in-production";

export interface AuthConfig {
  secret: string;
  baseURL: string;
  dataDir: string;
  secureCookies: boolean;
  trustedOrigins: string[];
  usingDevSecret: boolean;
}

type Env = Record<string, string | undefined>;

export function isProductionRuntime(env: Env = process.env): boolean {
  return env.NODE_ENV === "production" && env.NEXT_PHASE !== "phase-production-build";
}

export function resolveAuthConfig(env: Env = process.env): AuthConfig {
  const production = isProductionRuntime(env);
  const raw = env.AUTH_SECRET?.trim() ?? "";
  if (production && raw.length < MIN_SECRET_LENGTH) {
    throw new Error(`AUTH_SECRET must be set to at least ${MIN_SECRET_LENGTH} random characters in production.`);
  }
  const usingDevSecret = raw.length < MIN_SECRET_LENGTH;
  const port = env.PORT || "3000";
  const baseURL = (env.AUTH_URL?.trim() || `http://localhost:${port}`).replace(/\/+$/, "");
  const url = new URL(baseURL);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const trustedOrigins = [url.origin];
  if (!production || local) trustedOrigins.push(`http://localhost:${port}`, `http://127.0.0.1:${port}`);
  return {
    secret: usingDevSecret ? DEV_SECRET : raw,
    baseURL,
    dataDir: env.AUTH_DATA_DIR?.trim() || ".auth-data", // relative paths resolve against the server's working directory
    secureCookies: url.protocol === "https:" || (production && !local),
    trustedOrigins: [...new Set(trustedOrigins)],
    usingDevSecret,
  };
}

export interface MailConfig {
  /** null = SMTP not configured (development prints links to the console; production sends nothing). */
  smtp: { host: string; port: number; user: string; password: string; from: string } | null;
  requireEmailVerification: boolean;
}

function flag(value: string | undefined, fallback: boolean): boolean {
  const v = value?.trim().toLowerCase();
  if (!v) return fallback;
  return ["1", "true", "yes", "on"].includes(v);
}

/** ALLOW_REGISTRATION (default true). The very first account can always be created, so a server is never locked. */
export function allowRegistration(env: Env = process.env): boolean {
  return flag(env.ALLOW_REGISTRATION, true);
}

/** SMTP_* and REQUIRE_EMAIL_VERIFICATION (default false; recommended in production together with SMTP). */
export function resolveMailConfig(env: Env = process.env): MailConfig {
  const host = env.SMTP_HOST?.trim() ?? "";
  const from = env.SMTP_FROM?.trim() ?? "";
  const port = Number(env.SMTP_PORT?.trim() || "587");
  return {
    smtp:
      host && from
        ? { host, port: Number.isInteger(port) && port > 0 ? port : 587, user: env.SMTP_USER?.trim() ?? "", password: env.SMTP_PASSWORD ?? "", from }
        : null,
    requireEmailVerification: flag(env.REQUIRE_EMAIL_VERIFICATION, false),
  };
}