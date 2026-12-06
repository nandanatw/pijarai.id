---
name: test-driven-development
description: Red-green-refactor discipline for new behaviour and bug fixes. Use when adding logic or fixing a bug where a regression test should lock the behaviour in.
---

# Test-Driven Development

Adapted in-repo (provenance: obra "test-driven-development") for PijarAI. No scripts.

## Loop

1. **Red** — write the smallest failing test that expresses the desired behaviour. Run it; confirm it fails for the right reason.
2. **Green** — write the minimum code to pass. No speculative extras.
3. **Refactor** — clean up with the test green; keep behaviour fixed.

## When to write the test first

- Billing math (credit/debit, clamp, idempotency).
- Gateway transforms (usage mapping, model-id format).
- Pure helpers (formatting, parsing, markdown escaping).
- Any bug fix: reproduce with a failing test before changing code.

## Repo conventions

- Test runner is Jest (via turbo `pnpm test`). Put specs beside the code or in the package's test dir following existing files.
- Assert on observable contracts, not implementation details.
- Keep tests deterministic: no real network, no wall-clock sleeps, no shared mutable state.

## Anti-patterns

- Test written after the code to match whatever it does.
- Asserting on private internals.
- A test that passes without the production change (it does not prove anything).
