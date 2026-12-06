# AGENTS.md

Guidance for agent coding tools working in the **PijarAI** repository. Read this and `.kilo/skills/pijarai-conventions/SKILL.md` before changing code.

## What this repo is

Platform reseller API AI. **Satu API, Banyak Kemungkinan.** pnpm + Turborepo monorepo:

```
apps/
  api        NestJS gateway + billing + admin REST (OpenAI-compatible + Anthropic /v1/messages)
  console    Next.js 14.2 customer + admin dashboard (dark-first)
  docs       Next.js 14.2 documentation
packages/
  types        shared enums, DTOs, billing types
  upstream     UpstreamProvider port + MockUpstream
  nine-router  9Router admin/HTTP client
docker/        compose.dev.yml / compose.prod.yml / Caddyfile
```

## Commands

**Validation gates — run before claiming any task done:**

```bash
pnpm lint          # ESLint flat config, repo-wide
pnpm typecheck     # tsc across all packages (turbo)
pnpm test          # unit tests (Jest, turbo)
pnpm build         # turbo build
pnpm --filter @pijarai/console build   # after any console change
```

**Dev / database:**

```bash
pnpm dev           # turbo dev (all apps)
pnpm db:generate   # prisma generate
pnpm db:migrate    # prisma migrate
pnpm db:seed       # prisma seed
```

**Deploy (on the VPS):** `bash scripts/deploy.sh` (builds all, migrates, `--wait`). `bash scripts/init-env.sh` generates `.env` first. The console app has no seed.

Notes:
- `@typescript-eslint/no-unused-vars` is an **error** (ignore by prefixing `_`). Unused imports break `pnpm lint`.
- Docker console image is `node:22-alpine` (musl), built with `corepack` + `pnpm@11.3.0`. Verify builds that touch the console toolchain inside that image, not only locally.
- Node >= 20, `packageManager: pnpm@11.3.0`.

## Hard rules

1. **Do not touch billing/gateway logic** without tests. Money-path invariants live in `apps/api`/`packages/*`.
2. **Model catalog source is WeizeRouter, not 9Router.** `upstreamModelId = weizerouter-<tier>/<id>`. Never seed placeholder models; run `POST /admin/models/sync` instead.
3. **Balance must never go negative**; billing is idempotent-after-lock (advisory lock via `$executeRaw`, then credit/debit clamped).
4. **Do not remove the manually-set CORS headers** on hijacked SSE replies.
5. **Never commit `.env*` or secrets.**
6. **Do not edit** `docs/SECURITY-AUDIT.md` or `docs/GO-LIVE-RUNBOOK.md`.
7. **Migrate UI incrementally** — the console must build and stay deployable at every step.

## UI/UX system (current phase)

- **Dark-only.** Design tokens in `apps/console/src/app/globals.css` (`@theme`/`:root`), consumed as Tailwind utilities. No raw hex in components.
- **Tailwind v4 + shadcn/ui.** Components copied to `apps/console/src/components/ui`; use `cn()` from `@/lib/utils`. Keep `"use client"` where hooks/Radix are used.
- **i18n:** every user-facing string goes through `t()` from `@/lib/i18n`. Locale is ID-only for now; do not hardcode UI text.
- **AppShell** (sidebar + topbar + ⌘K command palette) is the shared shell; auth pages use a minimal layout without the sidebar.
- Data goes through `@/lib/api` (`api.*`, `api.authFetch`, `downloadFile`); never raw `fetch` for app data.
- Every screen needs loading, empty, and error states — never a blank region.
- Keep `apps/console/src/app/globals.css` legacy classes until the last page is migrated.

## Skills

Project-scoped skills live in `.kilo/skills/<name>/SKILL.md`. Provenance and the reviewed permission surface are in `.kilo/skills/README.md`. Most relevant here:

- `pijarai-conventions` — repo invariants (read first).
- `systematic-debugging`, `find-bugs`, `verification-before-completion` — correctness and "no false done".
- `static-analysis`, `code-review`, `gh-fix-ci`, `test-driven-development`, `webapp-testing`.
- `react-best-practices`, `shadcn`, `frontend-design`, `emil-design-engineering`, `impeccable`, `web-design-guidelines`, `ui-ux-pro-max`, `interface-review`.

External skills are adopted only after review; prefer copy-into-repo over running an external installer.
