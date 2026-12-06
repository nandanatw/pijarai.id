---
name: find-bugs
description: Adversarial bug hunt before shipping a change. Use when reviewing a diff, a feature branch, or a completed implementation to find correctness, security, and edge-case defects the author missed.
---

# Find Bugs

Adapted in-repo (provenance: Sentry "find-bugs" review methodology). Read-only analysis; no tools or hooks.

## Focus areas

- **Off-by-one / boundaries**: empty arrays, page 0 vs 1, `<=` vs `<`, first/last element.
- **Null / undefined**: `?.` vs `!`, empty API bodies, missing optional fields (`noUncheckedIndexedAccess` is on here).
- **Async**: unawaited promises, race conditions, double-submit, stale closures, missing abort.
- **State**: setState after unmount, useEffect dependency gaps, refetch loops.
- **Money / billing** (highest priority here): balance going negative, double credit/debit, missing idempotency, rounding, units (tokens vs credits).
- **Security**: missing auth on a route, token leakage into logs, injection, XSS via `dangerouslySetInnerHTML`.
- **Error handling**: swallowed errors, error path that leaves locks/holds unheld.
- **Concurrency**: advisory locks, SSE hijack, shared mutable module state.

## Method

1. Read the diff, then read the surrounding code (not just changed lines).
2. For each function, ask "what input breaks this?" and "what other caller is affected?".
3. Trace one full happy path and two failure paths end-to-end.
4. Report each finding as: location (`file:line`), severity, trigger, impact, suggested fix.
5. Rank by likely real-world impact; do not flood with style nits.
