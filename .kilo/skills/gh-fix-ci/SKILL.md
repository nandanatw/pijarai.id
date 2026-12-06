---
name: gh-fix-ci
description: Diagnose and fix failing GitHub Actions CI from logs. Use when a workflow check fails and you need to map the log to a code fix and re-run.
---

# Fix CI From Logs

Adapted in-repo (provenance: OpenAI "gh-fix-ci"). Documents the workflow; uses `gh` only when the user asks.

## Workflow

1. Find the failing run: `gh run list --limit 10`, then `gh run view <id> --log-failed`.
2. Identify the failing step and job. Distinguish:
   - **Build/test failure** → code or config bug.
   - **Infrastructure failure** → cache, network, runner image, flaky.
   - **Env/secret missing** → workflow config, not code.
3. Reproduce locally with the same command the workflow runs (for this repo: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm --filter @pijarai/console build`).
4. Fix the root cause; re-run the exact failing command locally and read output.
5. Push; re-check with `gh run watch <id>`.

## Repo notes

- `pnpm lint` uses flat `eslint.config.mjs`; unused imports are errors.
- Docker console build uses `node:22-alpine` (musl) and `corepack` + `pnpm@11.3.0`; a Tailwind v4 build must be verified in that image, not only locally.
- Do not disable a check to make CI green; fix or justify with a scoped ignore.

## Guardrails

- Do not force-push or rewrite history to hide a failure.
- Do not commit secrets surfaced in logs.
