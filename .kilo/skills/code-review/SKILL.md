---
name: code-review
description: Structured code review for a diff or PR. Use to assess correctness, maintainability, security, and test coverage before merge, producing actionable, prioritised comments.
---

# Code Review

Adapted in-repo (provenance: Sentry "code-review") for PijarAI. Read-only analysis.

## What to check

- **Correctness**: does it do what the task says? Edge cases, error paths, async safety.
- **Scope**: is the change minimal, or does it sneak in unrelated refactors?
- **Security**: authz on routes, no secret logging, input validation, XSS in rendered HTML.
- **Money path** (here): never let balance go negative, idempotency after locks, correct token units, advisory-lock usage around read-modify-write.
- **Tests**: new behaviour covered? Bug fix has a regression test? Tests meaningful, not tautological?
- **Consistency**: matches repo conventions (`api.*` client, existing patterns, no new deps without reason).
- **Types**: no new `any`; `noUncheckedIndexedAccess` respected.
- **Lint/CI**: unused imports are errors; build must stay green.

## How to comment

- Prefix severity: `[blocker]`, `[should]`, `[nit]`, `[question]`.
- Point to a line, explain why it matters, suggest a concrete fix.
- Praise correct non-obvious decisions briefly; do not pad.
- Separate "must fix to merge" from "consider later".

## Guardrails

- Review the whole diff, not just the latest commit.
- Do not approve with unresolved blockers; do not rubber-stamp.
- Do not ask for style changes the linter already enforces.
