# Audit 3: Social Media workspace (2026-12-14)

**Scope:** everything added on top of `3b840a2`: workspace switcher (`src/components/WorkspaceNav.tsx`, app layout), `src/lib/social/*`, the four Social pages and their server actions, two API routes (`/api/social/images`, `/api/social/images/[id]`), the social draft loop in the worker, the `20261214000000_social_desk` migration, `callClaudeJson` extracted from the Master Editor's Claude Code provider (behaviour unchanged), social data in the account export, and a dependency override (`effect` ≥ 3.22.6).
**Method:** unit and database tests; live attack suite and both browser end-to-end tests (editor desktop, social on an iPhone 13 viewport) against the running app with `AI_PROVIDER=rules`; screenshots inspected.
**Result:** 121 unit/integration tests pass (28 new), attack suite 105 checks pass (19 new), editor E2E passes, social E2E passes (22 checks), `npm audit --audit-level=high`: 0, production build clean.

## Verdict: SHIP WITH NOTES

## Findings

| # | Severity | Finding | Fix | Proven by |
| --- | --- | --- | --- | --- |
| 1 | High | **The automatic gate was already red on main**: new advisories for `effect` (ReDoS, via `prisma` CLI → `@prisma/config`) and moderate ones for `css-what` and `fast-xml-parser`. | `overrides.effect = ^3.22.6` (same major, patched); `npm audit fix` for the moderates. | `npm run audit:deps` → 0 vulnerabilities |
| 2 | Medium | **Style images could be opened as a page** with the app-wide CSP only; the per-route `sandbox` header was overwritten by the global one in `next.config.ts`. | The global headers skip `/api/social/images/*`, which gets the same headers with `default-src 'none'; sandbox`. | attack suite "image served sandboxed" |
| 3 | Medium | **Boost approvals racing** could have exceeded the weekly cap (two taps at once). | Cap check and update in one `writeTransaction`. | "two approvals at the same moment can't break the cap" |
| 4 | Low | Success messages vanished when the page re-rendered (boost, starter week). | Instructions moved onto the page itself. | social E2E |

## Checked and passing
- **No invented quotes**: quotes must match a non-spoiler chapter word for word; other quoted text must be in the book; ideas failing any check are dropped, never "repaired" (unit tests with a fake writer).
- **Spoilers**: spoiler chapters are never in the prompt (tested on the prompt text); forbidden words anywhere in either version drop the idea; approval is blocked if an edit adds one (E2E).
- **Money**: boosts only for live Facebook posts with numbers, $3–7, never over the cap, owner-scoped; the app never spends money or calls an ads API.
- **Publishing**: nothing posts by itself; Buffer gets drafts only; the key stays in `.env`, is sent only to `api.buffer.com`, and channel ids are validated before being placed in the request.
- **Uploads**: type sniffed from bytes (JPEG/PNG/WebP/GIF only); SVG and HTML disguised as images refused (422); 10 MB and 20-image limits; random storage keys; file names can't carry paths.
- **Request guard**: social pages refuse a foreign Host (raw-socket DNS-rebinding test); cross-site uploads refused (403); malformed uploads are 400, not 500; unknown and traversal image ids are 404.
- **Ownership**: every action goes through the owner's desk; another owner's post can't be boosted (tested).
- **Background drafting**: compare-and-set claim (a second claim gets nothing), failures recorded in plain language and not retried automatically for 6 hours, worker shutdown releases the lock.
- **Editor untouched**: the full editor E2E and all earlier tests pass; `callClaudeJson` keeps the same CLI flags (no tools, no MCP, no settings, API keys stripped).

## Not tested
- **Real Claude output for social drafts** (CI has no subscription). The guards above make bad output harmless, but tone and quality need a look on Mark's computer.
- **Buffer against the live API**: request shape from Buffer's docs (2026-12); tested with a mocked endpoint. If Buffer refuses a scheduled draft, the code falls back to a queued draft.
- HEIC photos from iPhones are refused with a message (share as JPEG).

## Residual risks
- Numbers are typed by hand, so the learning loop is only as good as what's entered.
- The app has no login; the social desk inherits the home-network-only rule.
