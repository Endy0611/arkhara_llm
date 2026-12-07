# Multi-user accounts (contract, 2026-12-07, decision D-32; supersedes "single owner" in D-31)

## Accounts (frontend, Better Auth)
- `/register` (name, email, password >= 12 + confirm) is open while `ALLOW_REGISTRATION=true` (default true). The FIRST user ever
  becomes `admin`; everyone after is `user`. The existing owner becomes admin.
- `/login` has links "Forgot password?" -> `/forgot-password` and "No account? Create one" -> `/register` (hidden if registration is closed).
- `/forgot-password` -> Better Auth `requestPasswordReset`; email via SMTP (`SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM`,
  nodemailer). Always show the same neutral message ("If an account exists, we sent a link") - no user enumeration. Without SMTP:
  development prints the reset link to the server console (clearly marked dev-only); production shows "Password reset by email is not
  configured on this server. Ask the administrator." `/reset-password?token=` sets the new password and signs out other sessions.
- `REQUIRE_EMAIL_VERIFICATION` (default false; documented as recommended in production with SMTP).
- `/setup` is removed (redirect to `/register`). `GET /api/auth/state` -> `{ signedIn, registrationOpen, emailEnabled }`.
- Admin-only screens: system Settings (models, tools/MCP, generation/retrieval/chunking), Backup. Normal users see Settings -> Account only.
  The sidebar hides what a user cannot use. Server side, admin-only actions return `FORBIDDEN` for users.

## Identity to the backend
- `lib/api.ts` sends, with `X-Internal-Token`, the headers `X-User-Id` (Better Auth user id) and `X-User-Role` (`admin` | `user`) taken from
  the server-side session for EVERY backend call. No session -> no call (`run()` already refuses).
- The backend trusts these headers ONLY after the internal token check passed. Missing `X-User-Id` on a non-public route -> 401 `UNAUTHORIZED`.
  `/public/*` and `/health` are unchanged (bots are found by id and key, not by user).

## Data separation (backend, migration 0005)
- `owner_id` (string, indexed) on `documents`, `conversations`, `bots`. Existing rows get `NULL` and are adopted by the first admin request
  (`UPDATE ... SET owner_id=:admin WHERE owner_id IS NULL`, once, idempotent).
- EVERY admin-API read and write is filtered by the caller's `owner_id`: documents (list, detail, chunks, preview, page image, reprocess,
  reprocess-all, delete, sample), conversations, messages, chat ask/regenerate/cancel, retrieval inspector, export, bots (all of /bots/*),
  stats, playground. Another user's id -> 404 (never 403, so ids are not confirmed). Chat scope "all" = the caller's READY documents only;
  "selected" ids must all belong to the caller. Bot documents must belong to the bot's owner.
- Duplicate detection is per user: unique (`owner_id`, `checksum`) instead of global `checksum`.
- Admin-only backend routes (403 `FORBIDDEN` for `user`): `PUT /system/settings`, `PUT /tools/settings`, `GET /system/backup`.
  Read-only system status/models stay available to everyone signed in.
- Per-user limits (settings): `MAX_DOCUMENTS_PER_USER=200`, `MAX_BOTS_PER_USER=10` -> 422 `QUOTA_EXCEEDED`.
- Tests: two users A and B; B gets 404 for every A resource (each endpoint above), B's chat never retrieves A's chunks (vector and keyword),
  duplicate upload allowed across users, admin-only routes, adoption of legacy rows, missing identity headers.