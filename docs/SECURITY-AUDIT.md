# PijarAI — Security Audit (Phase 9)

Scope: the PijarAI gateway, billing, auth, payments, and 9Router integration as
authored. This documents controls, verified mitigations, and remaining open
items. Reviewed against OWASP API Top 10.

## Summary

| Area | Status | Notes |
|---|---|---|
| Secret management | ✅ | Fail-fast on missing `ENCRYPTION_KEY`/JWT secrets; no code defaults |
| Password hashing | ✅ | Argon2id |
| API key storage | ✅ | SHA-256 hash only; raw shown once |
| Secrets at rest | ✅ | AES-256-GCM for `NineRouterKey`/`ProviderConfig` |
| Authn/authz | ✅ | JWT + RBAC guard; suspension enforced on every request |
| Rate limiting | ✅ | Redis fixed-window per API key / IP |
| Brute-force lockout | ✅ | 5 attempts / 15 min on login (Redis + in-memory fallback) |
| Webhook integrity | ✅ | HMAC over raw body, signature-first, amount + server status verified |
| Billing integrity | ✅ | Append-only ledger, row locks + advisory locks, no negative balance |
| Error leakage | ✅ | Global filter; unhandled errors → generic 500 |
| Security headers | ✅ | @fastify/helmet |
| CORS | ✅ | Configurable allow-list |
| SSRF | ⚠️ | Upstream URLs are admin-configured, not user input (see below) |
| Audit log | ✅ | Balance changes, provider config, customer status |

## Verified mitigations

1. **Suspended accounts** are rejected on both the JWT path (`verifyAccessToken`)
   and the API-key path (`GatewayService.authenticate`).
2. **Webhook poisoning** (CVE-class): the signature is verified *before* any DB
   write; an unsigned request can no longer occupy a unique `eventId`.
3. **Amount tampering**: a PAID webhook is credited only when
   `event.amountIdr === deposit.priceIdr` and the provider confirms `PAID`.
4. **Balance cannot go negative**: `settle` clamps the debit to the vault balance
   under a per-vault advisory lock; idempotent via unique `usage:{requestId}`.
5. **Proxy spoofing**: `trustProxy` is configurable; when false, `X-Forwarded-For`
   is ignored so IP-based limits cannot be evaded.
6. **Request-size abuse**: gateway rejects bodies > 1 MB before the hold.

## Open items / recommendations

- **SSRF**: `WEIZEROUTER_BASE_URL` / `NINEROUTER_BASE_URL` are admin/env values,
  never customer-supplied, so SSRF surface is limited to admin misconfiguration.
  Recommended hardening: validate the URL scheme/host allow-list at config load.
- **CSRF**: the console uses bearer tokens in `localStorage` (not cookies), so
  classic CSRF does not apply. If the console migrates to cookie auth, add a
  CSRF token + `sameSite=strict`.
- **Token storage (console)**: `localStorage` is XSS-readable. Recommended:
  move to httpOnly cookies with a BFF, or shorten access-token TTL.
- **2FA / IP allow-list** for admin: not implemented; recommended before public
  admin exposure.
- **Dependency scanning**: run `pnpm audit` and enable Dependabot in CI.
- **9Router exposure**: keep it internal-only (no published ports); its loopback
  bypass means anything reaching it locally needs no key.
- **Load/DoS**: rate limiting is per key/IP; add a global concurrency cap at the
  reverse proxy (Caddy) for volumetric protection.

## Verification commands

```bash
pnpm --filter @pijarai/api test          # unit: billing, usage, webhook, email, provider
pnpm --filter @pijarai/api build
API_BASE_URL=http://localhost:3001 API_KEY=pk_live_... \
  CONCURRENCY=50 REQUESTS=1000 pnpm --filter @pijarai/api loadtest
```
