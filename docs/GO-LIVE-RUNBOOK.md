# PijarAI — Go-Live Runbook (Phase 10)

Operational steps to take PijarAI from skeleton to production. Phase 10 depends
on WeizeRouter reseller access; everything before it is code-complete.

## 0. Prerequisites

- VPS with Docker + Compose v2, ≥ 8 vCPU / 16 GB RAM (see compose limits).
- DNS: `api.pijarai.id`, `console.pijarai.id`, `docs.pijarai.id`, apex `pijarai.id`
  → VPS IP. Caddy issues TLS automatically.
- WeizeRouter reseller account **approved**; REGULAR + PREMIUM master keys issued.

## 1. Secrets

Generate strong secrets and put them in `.env` (never commit):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # ENCRYPTION_KEY
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"      # JWT secrets
```

Required (fail-fast if missing): `DATABASE_URL`, `ENCRYPTION_KEY`,
`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `POSTGRES_PASSWORD`,
`NINEROUTER_API_KEY_SECRET`, `NINEROUTER_INITIAL_PASSWORD`,
`NINEROUTER_JWT_SECRET`, `NINEROUTER_MACHINE_ID_SALT`, `NINEROUTER_IMAGE`,
`GRAFANA_ADMIN_PASSWORD`, `SEED_ADMIN_PASSWORD`, `BREVO_API_KEY`,
`TRIPAY_BASE_URL`, `TRIPAY_CALLBACK_URL`.

- **9Router `MACHINE_ID_SALT` must match** between PijarAI and the 9Router
  container (CLI-token auth). Verify as the first Phase-3 task; cookie-login is
  the fallback.
- Set `CORS_ORIGINS=https://console.pijarai.id`.
- Set `EMAIL_REQUIRE_VERIFICATION=true`.

## 2. First boot

```bash
docker compose -f docker/compose.prod.yml up -d postgres redis nine-router
docker compose -f docker/compose.prod.yml run --rm api \
  sh -lc "pnpm --filter @pijarai/api prisma:deploy && pnpm --filter @pijarai/api prisma:seed"
docker compose -f docker/compose.prod.yml up -d api worker console docs caddy prometheus grafana
```

## 3. Provider onboarding (needs reseller keys)

1. Log into the console as the seeded admin.
2. **Admin → Providers**: paste the REGULAR and PREMIUM master keys, save.
3. Click **Daftarkan ke 9Router** — creates an openai-compatible node + key
   connection per vault.
4. **Admin → Models → Sinkron** — pull the live model catalog; set tier +
   multiplier per model (multiplier must match WeizeRouter's actual debit).
5. Smoke test: create a test customer, top up via Tripay sandbox, call
   `POST /v1/chat/completions` and confirm the vault balance decreases exactly.

## 4. Reconciliation & billing verification

- Confirm the debit formula against WeizeRouter's panel for a sample request
  (multiplier application, rounding, cache treatment). If it differs, adjust
  `BillingService.computeBilling`.
- Watch `estimated=true` rows: these used the 2000-token estimation buffer and
  are the likeliest source of drift.
- Daily reconciliation runs at 03:00 (worker). Review **Admin → Reconciliation**
  for diffs.

## 5. Monitoring

- Prometheus: `http://127.0.0.1:9090` (SSH tunnel only).
- Grafana: `http://127.0.0.1:3000` (SSH tunnel only) — dashboard "PijarAI — Gateway".
- Alert suggestions (add in Grafana): error-rate > 2% 5m; hold-rejected spike;
  reconciliation diff > 0; `/health` down; Redis/Postgres down.

## 6. Backups

- `BACKUP_DIR=/backups` enables daily `pg_dump` (02:00, worker), pruned after
  `BACKUP_RETENTION_DAYS` (default 14). Also snapshot the `ninerouter-data` volume.

## 7. Rollback

- App: `docker compose ... up -d --no-deps api console docs` after pinning the
  previous image tag.
- DB: restore the latest `pg_dump`; Prisma migrations are forward-only, so
  prefer restoring over down-migrating.

## 8. Pre-launch checklist

- [ ] All secrets rotated from any dev values; `ENCRYPTION_KEY` backed up.
- [ ] 9Router has **no published ports**; only `api`/`worker` reach it.
- [ ] `CORS_ORIGINS` locked to the console origin.
- [ ] `EMAIL_REQUIRE_VERIFICATION=true`; Brevo sender verified.
- [ ] Tripay production base URL + callback URL reachable over HTTPS.
- [ ] Admin account password rotated post-seed.
- [ ] Rate limits reviewed for expected traffic.
- [ ] Load test run: `CONCURRENCY=50 REQUESTS=1000 pnpm --filter @pijarai/api loadtest`.
