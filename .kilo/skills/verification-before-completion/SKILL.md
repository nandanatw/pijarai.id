---
name: verification-before-completion
description: Stop false "done" claims. Use before reporting any task complete, especially billing, auth, streaming, migrations, and deploys. Requires running the real gates and reading their output, not assuming.
---

# Verification Before Completion

Adapted in-repo (provenance: obra "verification-before-completion" methodology) for PijarAI. No scripts or hooks.

## Rule

You have not finished until you have run the real check and read its output. Intent, plausibility, and "looks right" are not verification.

## Checklist

1. Name the acceptance criteria from the request/plan. If none are explicit, state what you are treating as done.
2. Run the actual commands (for this repo, in `AGENTS.md`):
   - `pnpm lint && pnpm typecheck && pnpm test`
   - `pnpm --filter @pijarai/console build` after UI changes
3. Read the full output. "Ran it" is not "it passed". Paste the pass/fail lines.
4. For behavioural changes, exercise the path (curl /E2E / manual smoke), not just compile.
5. Check you did not break a neighbour: unused imports (lint error here), other packages that import what you changed.
6. State residual risk and anything you did NOT verify.

## Forbidden completions

- "Should work now."
- "Lint likely passes."
- Claiming success from a truncated or unread command output.
- Marking a plan step done without the corresponding run.

## When genuinely blocked

Say what is blocked, what you tried, and what evidence is missing. Do not fabricate a green result to close the loop.
