# PijarAI

Platform reseller API AI. **Satu API, Banyak Kemungkinan.**

Monorepo TypeScript (pnpm + Turborepo): gateway OpenAI-compatible (`apps/api`),
PijarAI Console (`apps/console`), PijarAI Docs (`apps/docs`), plus shared
packages (`packages/*`).

## Layout

```
apps/
  api        NestJS gateway + billing + admin REST
  console    Next.js customer + admin dashboard
  docs       Next.js documentation
packages/
  types      shared enums, DTOs, billing types
  upstream   UpstreamProvider port + MockUpstream
  nine-router 9Router admin/HTTP client
docker/
  compose.dev.yml / compose.prod.yml / Caddyfile
```

## Deploy ke produksi

Lihat **[DEPLOY.md](./DEPLOY.md)** untuk panduan lengkap (VPS + Cloudflare).
Ringkasnya, di VPS:

```bash
git clone https://github.com/nandanatw/pijarai.id.git && cd pijarai.id
bash scripts/init-env.sh     # generate .env otomatis (catat password admin)
bash scripts/deploy.sh       # build + migrate + seed + up semua service
```

### Auto-deploy (opsional)

Setiap push ke `main` yang lolos CI otomatis ter-deploy ke VPS via GitHub
Actions. Isi kredensial VPS sekali di GitHub Secrets — lihat
**[docs/AUTO-DEPLOY.md](./docs/AUTO-DEPLOY.md)**.

## Quick start (development)

```bash
corepack enable
pnpm install
cp .env.example .env          # fill secrets
docker compose -f docker/compose.dev.yml up -d postgres redis nine-router
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Without Docker (dev with `UPSTREAM_DRIVER=mock`), point `DATABASE_URL` and
`REDIS_URL` at any reachable PostgreSQL/Redis.

## Billing model

Token-based, two vaults (**REGULAR** / **PREMIUM**), mirroring WeizeRouter.
Debit per request = `ceil((prompt_tokens + completion_tokens) × multiplier)`
from the vault matching the model tier. Every mutation is an append-only
`TokenLedger` row inside a `SELECT ... FOR UPDATE` transaction.

## Development

```bash
pnpm lint          # ESLint (flat config, repo-wide)
pnpm typecheck     # tsc across all packages
pnpm test          # unit tests
pnpm build         # turbo build
```

Console UI system (this phase): **dark-only**, Tailwind CSS v4 + shadcn/ui. Design
tokens live in `apps/console/src/app/globals.css` (`@theme`/`:root`); components live
in `apps/console/src/components/ui`. All user-facing text goes through `t()` from
`@/lib/i18n` (locale ID-only for now). The shared shell (`AppShell`) adds a sidebar,
topbar, and a ⌘K command palette. Run `pnpm --filter @pijarai/console build` after
any console change.

Agent guidance and the reviewed skill set live in `AGENTS.md` and `.kilo/skills/`.

CI runs the same pipeline on push/PR (`.github/workflows/ci.yml`) with
PostgreSQL + Redis services, including a migrate + seed smoke test.

## Security & load testing

```bash
pnpm --filter @pijarai/api test          # unit tests (billing, webhook, email, provider, filters)
pnpm --filter @pijarai/api build

# Streaming gateway load test (needs a running API + funded customer key):
API_BASE_URL=http://localhost:3001 API_KEY=pk_live_... \
  CONCURRENCY=50 REQUESTS=1000 pnpm --filter @pijarai/api loadtest
```

Metrics: the api exposes `GET /metrics` (Prometheus). `compose.prod.yml` runs
Prometheus + Grafana (loopback-only) with a pre-provisioned "PijarAI — Gateway"
dashboard. See `docs/SECURITY-AUDIT.md` (Phase 9) and
`docs/GO-LIVE-RUNBOOK.md` (Phase 10).

## Status

Greenfield build. Reseller upstream access pending → platform runs against
`MockUpstream`. See `apps/api` and the plan document for phase detail.
