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
