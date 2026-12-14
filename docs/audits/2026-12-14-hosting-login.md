# Audit 4: password login and Render hosting (2026-12-14)

**Scope:** `src/lib/security/session.ts`, `src/middleware.ts`, `src/lib/security/request-guard.ts` (Render host), `/login`, `/api/login`, `/api/logout`, sign-out button, `render.yaml`, docs.
**Result:** 128 unit tests pass (7 new), attack suite and both browser tests pass (no password, as at home), `npm audit` 0, build clean. Manual runs against the built app with `APP_PASSWORD`, `RENDER` and `RENDER_EXTERNAL_HOSTNAME` set (below).

## Verdict: SHIP WITH NOTES

## Checked
- Without `APP_PASSWORD`, nothing changes at home (all earlier tests).
- With it: pages redirect to `/login?next=…` (307), APIs answer 401, a forged or tampered cookie is refused, a correct login sets an `HttpOnly`, `SameSite=Lax` cookie (`Secure` behind https), and `next=//evil.example` is turned into `/dashboard`.
- Wrong passwords: 10 per address, 50 overall, then 429 for 15 minutes; the address is the last `X-Forwarded-For` entry (the one Render's proxy adds).
- Cross-site login attempt refused (403). Changing `APP_PASSWORD` or `SESSION_SECRET` invalidates every session.
- `RENDER` set without a password: every request is 503 with instructions.
- With a password: the app's own `*.onrender.com` name is answered, any other `*.onrender.com` name is 421 (raw-socket test).
- The Claude Code CLI installs in the build (`npm install --no-save @anthropic-ai/claude-code`) and runs from `node_modules/.bin/claude` (`2.1.346` checked). It authenticates with `CLAUDE_CODE_OAUTH_TOKEN` (one-year token from `claude setup-token`); `runClaude` still strips API keys, so it can't bill an API account.

## Not tested
- A real Render deploy (no Render account here) and a real setup-token in a hosted container.
- Memory on the 512 MB Starter plan during a long book edit plus social drafting.

## Residual risks
- A single shared password; anyone who has it has everything. Use a long one and don't reuse it.
- The login brake is in memory and resets on restart.
