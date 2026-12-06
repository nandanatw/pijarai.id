---
name: pijarai-conventions
description: PijarAI repo invariants and conventions — model catalog source, upstream model-id format, billing rules, SSE CORS, i18n/Tailwind conventions, and the validation commands. Use for any change in this repository, especially billing, gateway, models, auth, and console UI.
---

# PijarAI Conventions

Project-scoped skill. Read before changing code in this repo. These are invariants from the security audit — breaking them is a regression.

## Repo shape

- pnpm + Turborepo monorepo. Apps: `apps/api` (NestJS gateway + billing + admin REST), `apps/console` (Next 14.2 console), `apps/docs` (Next 14.2 docs). Packages: `packages/types` (shared enums/DTOs/billing types), `packages/upstream` (UpstreamProvider port + MockUpstream), `packages/nine-router` (9Router admin/HTTP client).

## Model catalog (source of truth)

- The real model catalog (ids + `product_tier`) comes from **WeizeRouter**, NOT 9Router's provider view.
- `upstreamModelId` format: `weizerouter-<tier>/<id>`, e.g. `weizerouter-regular/wz/ministral-3-3b`, `weizerouter-premium/claude-opus-5`.
- Provider node prefix per tier: `weizerouter-regular` / `weizerouter-premium`.
- **Never seed placeholder models.** To (re)populate the catalog, run `POST /admin/models/sync` (Admin panel or API); do not insert rows by hand.
- Known upstream data issues (NOT UI bugs, do not "fix" in UI work): `cx/*` returns empty/502; `claude-*` returns 403 (reseller-only). Disable them via Admin → Models — a separate concern.

## Billing (money path — handle with care)

- Two vaults: **REGULAR** / **PREMIUM**, mirroring WeizeRouter.
- Debit per request = `ceil((prompt_tokens + completion_tokens) × multiplier)` from the vault matching the model tier.
- Every mutation is an append-only `TokenLedger` row inside a `SELECT ... FOR UPDATE` transaction (advisory lock via `$executeRaw`).
- **Balance must never go negative** — credit/debit are clamped.
- **Idempotency is applied after acquiring the lock** (release/credit), not before.
- Never change billing/gateway logic without tests. UI changes must use the existing API contract only.

## Gateway / streaming

- OpenAI-compatible surface plus an Anthropic-compatible `/v1/messages`.
- SSE responses are hijacked; the CORS headers (including origin) must be set manually on the hijacked reply. Do not remove them.
- Playground stream endpoint: `/v1/playground/chat` (session JWT, `scope: "user"` rate limit), SSE, with `reasoning_content|reasoning` fallbacks and a tail-buffer flush.

## Console client conventions

- All app data goes through `@/lib/api`: `api.*`, `api.authFetch` (bearer token for SSE), `downloadFile` (authenticated blob download). Do **not** call raw `fetch` for app data — you would lose the de-duped 401 refresh and bearer injection.
- Markdown rendering is self-contained in `@/lib/markdown.ts` (HTML-escaped, copy buttons via `data-code`). Do not replace it with a library without re-verifying XSS escaping.
- Playground persistence: `@/lib/chat-store.ts` (`pijarai_playground_v1`, 50-conversation cap).
- Guards: `@/components/require-auth.tsx`, `require-admin.tsx` wrap pages; keep them client-side.
- Every page must render loading, empty, and error states. Never a blank region (the empty-AI-bubble bug is fixed; do not regress it).

## UI system (this phase)

- **Dark-only.** Tokens live in `apps/console/src/app/globals.css` under `@theme`/`:root`. Use semantic tokens/Tailwind utilities, not raw hex.
- **Tailwind v4 + shadcn/ui.** shadcn components are copied into `apps/console/src/components/ui`; `cn()` from `@/lib/utils`. Keep `"use client"` where hooks/Radix are used.
- **All user-facing strings go through `@/lib/i18n`'s `t()`.** Locale is ID-only now; the module must accept `en` later without changing callers. Never hardcode UI text.
- AppShell (sidebar + topbar + ⌘K command palette) is the shared shell; auth pages use a minimal layout without the sidebar.
- Layout tweaks belong in Tailwind classes, not inline `style={{...}}`.

## Validation (run before claiming done)

```bash
pnpm lint          # ESLint flat config; unused vars are ERRORS (use ^_ prefix to ignore)
pnpm typecheck     # tsc across packages
pnpm test          # unit tests (Jest)
pnpm --filter @pijarai/console build   # after any console change
```

- Migrate incrementally; the console must build at every step (the VPS serves it).
- Keep `globals.css` alongside Tailwind until the last page is migrated.
- Docker console image is `node:22-alpine` (musl) + `corepack` pnpm@11.3.0; verify a Tailwind v4 build inside that image before mass migration.
- `bash scripts/deploy.sh` on the VPS (builds all, migrates, `--wait`); console has no seed.

## Do not

- Edit `docs/SECURITY-AUDIT.md` or `docs/GO-LIVE-RUNBOOK.md`.
- Change backend/billing/gateway logic in UI work.
- Commit `.env` files or secrets.
- Add a dependency without a clear reason; prefer what is already present.
