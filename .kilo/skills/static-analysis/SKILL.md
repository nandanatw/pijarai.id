---
name: static-analysis
description: Run and interpret static analysis (CodeQL, Semgrep, tsc, eslint) to find defects before review. Use for security scans, taint tracking, and catching classes of bugs grep can't.
---

# Static Analysis

Adapted in-repo (provenance: Trail of Bits static-analysis guidance). Documents the tools; does not install or run anything autonomously.

## Layers, cheapest first

1. **TypeScript** — `pnpm typecheck` (`tsc --noEmit`). Strict + `noUncheckedIndexedAccess` already on. Fix type errors as real signals, not with `any`.
2. **ESLint** — `pnpm lint`. Here `@typescript-eslint/no-unused-vars` is an **error** except `^_`-prefixed, and `no-explicit-any` is a warning.
3. **Semgrep** (optional, if installed) — pattern-based security rules:
   - `semgrep --config p/security-audit`
   - `semgrep --config p/typescript`
4. **CodeQL** (optional, if available) — deeper taint analysis for injection/authz flows:
   - `codeql database create`, then run `security-extended` queries.

## Interpreting results

- Triage: true positive / false positive / won't-fix. Record the reason.
- Prefer fixing root causes; suppress with a comment only with a justification.
- For this repo the risky surfaces are auth (JWT, guards), the gateway (SSE, upstream fetch), billing (Prisma raw SQL), and the console (XSS via markdown renderer).

## Do not

- Do not run scanners that upload code to a cloud service without explicit approval.
- Do not treat a clean scan as proof of correctness; it complements, not replaces, tests.
