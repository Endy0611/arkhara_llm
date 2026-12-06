/** Password rules shared by the setup form, the Account card and the server config (client-safe). */

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

export type PasswordProblem = "tooShort" | "tooLong" | "mismatch" | null;

export function checkPassword(password: string, confirmation?: string): PasswordProblem {
  if (password.length < PASSWORD_MIN) return "tooShort";
  if (password.length > PASSWORD_MAX) return "tooLong";
  if (confirmation !== undefined && confirmation !== password) return "mismatch";
  return null;
}

/** 0 (weak) to 4 (strong): a hint only, the server enforces the length. */
export function passwordStrength(password: string): number {
  if (!password) return 0;
  let score = 0;
  if (password.length >= PASSWORD_MIN) score++;
  if (password.length >= 16) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score++;
  return password.length < PASSWORD_MIN ? Math.min(score, 1) : score;
}