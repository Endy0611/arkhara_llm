/** Where to go after sign-in. Only same-origin relative paths are accepted (no open redirects). */
export const DEFAULT_AFTER_LOGIN = "/dashboard";

export function safeNext(raw: string | null | undefined): string {
  if (!raw || raw.length > 512) return DEFAULT_AFTER_LOGIN;
  // One leading slash, then not a second slash or backslash (protocol-relative), no control characters.
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return DEFAULT_AFTER_LOGIN;
  if (/[\u0000-\u001f\\]/.test(raw)) return DEFAULT_AFTER_LOGIN;
  try {
    const url = new URL(raw, "http://same.invalid");
    if (url.origin !== "http://same.invalid") return DEFAULT_AFTER_LOGIN;
    if (["/login", "/setup", "/register", "/forgot-password", "/reset-password"].includes(url.pathname)) return DEFAULT_AFTER_LOGIN;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return DEFAULT_AFTER_LOGIN;
  }
}