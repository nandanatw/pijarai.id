# Staff hardening audit record

Repository evidence and operator evidence are kept separate on purpose. A green local gate never proves HTTPS, proxy, migration, or live-cookie behaviour.

## 1. Scope of this hardening

| Plan item | Status in this change |
| --- | --- |
| Admin guard lifecycle (`key={pathname}` remount) | Fixed: `RequireAdmin` is stable across admin navigation. |
| No accidental admin fallback | Guard is default-deny: an admin route with no permission metadata returns 403. Covered by the metadata-driven route matrix (15 controllers) and the principal matrix. |
| Origin/CSRF policy | Exact HTTPS origin for mutations, safe-GET rule documented and tested. |
| Login abuse controls | Per-account (normalized email + IP) lockout with bounded window and in-process fallback. |
| Session hygiene | `createdAt`/`expiresAt` index, session listing, revoke-others, revoke-all, expired-session cleanup job. |
| Explicit staff permissions | `StaffPermission` enum, `role=owner|staff`, `permissions[]`, least-privilege default, owner compatibility path. |
| Finance mutation safety | Server-side direction/insufficient-balance rules already present; UI now previews and confirms customer/tier/amount/before/after/reason. |
| Audit trail quality | Staff auth/session events recorded; audit viewer filters by actor/action/entity/date range. |
| Monitoring | Staff auth events and permission/origin denials exposed as Prometheus counters. |
| Playwright matrix | Not added (see §6). Manual operator script documented instead. |
| Production canary | Documented, not executed here (see §6). |

## 2. Repository gates

Run from the repository root and keep the output:

```text
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @pijarai/console build
```

Automated suites that back the claims above:

- `apps/api/src/auth/admin-route-matrix.spec.ts` — enumerates all 15 admin controllers from Nest metadata and asserts `/admin` prefix, ADMIN role, no public route, a staff permission on each route, and `finance.mutate` on money mutations.
- `apps/api/src/auth/staff-principal-matrix.spec.ts` — anonymous, customer bearer, active staff cookie, revoked/expired/disabled staff, missing/wrong/exact Origin, permission allow/deny/owner-bypass, default-deny for a route without permission metadata, and the `AnyStaff` exemption.
- `apps/api/src/auth/auth.guard.spec.ts` — Origin gate specifics.
- `apps/api/src/auth/isolation.spec.ts` — legacy customer admin rejection, cookie digest, single-origin enforcement (lookalike host rejected), lockout, session listing/revocation/cleanup, owner identity.
- `apps/api/src/common/login-limiter.service.spec.ts` — normalized email+IP keying, lock expiry, success reset, Redis-down local fallback.
- `apps/api/src/metrics/metrics.service.spec.ts` — staff auth/denial counters.
- `apps/api/src/billing/*` — balance clamp and idempotency invariants unchanged.

## 3. Migrations added

All additive and backward-readable; no down-migration of production data:

- `20261210040000_staff_session_expiry_index` — `StaffSession.expiresAt` index for cleanup.
- `20261210050000_staff_session_created_at` — `StaffSession.createdAt` for session listing.
- `20261210060000_staff_permissions` — `StaffAccount.role`, `StaffAccount.permissions`. No blanket promotion: every existing account stays `role='staff'` with no permissions.
- `20261210070000_audit_log_filter_indexes` — `AuditLog(createdAt)` and `AuditLog(action, createdAt)` for the staff audit viewer filters.

> Bootstrap owner is an explicit post-deploy step, not a migration side effect:
> `node dist/staff-permissions.js <email> set <permissions...>` then
> `UPDATE "StaffAccount" SET "role"='owner' WHERE lower("email")='<email>';`
> This avoids silently escalating any leftover staff account at cutover.

Verify with `prisma migrate deploy` then `prisma migrate status` on the target database.

## 4. Staff provisioning and permissions

- Bootstrap owner: `pnpm --filter @pijarai/api staff:provision <email> --owner` with a fresh 16+ character password on stdin. Creates `role=owner` with all permissions.
- Additional staff: same command without `--owner`; they start with no permissions.
- Grant/revoke: `pnpm --filter @pijarai/api staff:permissions <email> grant finance.read finance.mutate`.
- Permission keys: `finance.read`, `finance.mutate`, `models.manage`, `providers.manage`, `support.manage`, `customers.manage`, `audit.read`, `backups.manage`, `quota.manage`, `reconciliation.read`.
- Never convert a customer account into staff and never create staff from seed.

## 5. Route/principal expectation matrix

For every discovered admin route, expected results:

| Principal | Expected |
| --- | --- |
| No cookie | 401 |
| Customer bearer | 401 (staff route ignores bearer) |
| Active staff cookie + permission | 200 |
| Active staff cookie, missing permission | 403 |
| Revoked / expired / disabled staff | 401 |
| Mutation without exact Origin | 403 |
| Mutation with exact Origin | allowed by origin gate |

Record the actual status codes and redacted headers per route in the operator log; do not paste cookie values or bearer tokens.

## 6. Live verification not performed here

These require the real stack and are deliberately not claimed:

- Playwright staff/customer matrix against a running console (Playwright is not a project dependency).
- Cookie flags, CORS, and revoke behaviour through Cloudflare/Caddy HTTPS.
- Production canary, backup restore, and rollback rehearsal.

Use `docs/STAFF-CUTOVER.md` for the ordered live procedure and stop conditions.
